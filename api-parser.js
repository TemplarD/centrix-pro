const puppeteer = require('puppeteer');
const fs = require('fs');

async function parseCategoryProducts(categoryUrl) {
    let browser;
    
    try {
        console.log(`Запуск API парсера для категории: ${categoryUrl}`);
        
        browser = await puppeteer.launch({
            headless: 'new',
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-accelerated-2d-canvas',
                '--no-first-run',
                '--no-zygote',
                '--single-process',
                '--disable-gpu'
            ]
        });
        
        const page = await browser.newPage();
        
        // Устанавливаем реальный User-Agent
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36');
        
        // Включаем перехват сетевых запросов для поиска API
        const apiResponses = [];
        
        page.on('response', async (response) => {
            const url = response.url();
            
            // Ищем API запросы с данными о товарах
            if ((url.includes('api') || url.includes('catalog') || url.includes('products') || url.includes('items')) &&
                !url.includes('analytics') && !url.includes('metrics') && !url.includes('tracking')) {
                
                try {
                    const contentType = response.headers()['content-type'] || '';
                    
                    if (contentType.includes('application/json') || url.includes('.json')) {
                        const data = await response.json();
                        
                        if (data && (data.products || data.items || data.data || Array.isArray(data))) {
                            console.log(`Найден API с товарами: ${url}`);
                            apiResponses.push({
                                url: url,
                                data: data
                            });
                        }
                    }
                } catch (error) {
                    // Игнорируем ошибки парсинга JSON
                }
            }
        });
        
        // Переходим на страницу категории
        console.log('Загрузка страницы категории...');
        await page.goto(categoryUrl, { 
            waitUntil: 'networkidle2',
            timeout: 60000 
        });
        
        // Ждем загрузки контента
        console.log('Ожидание загрузки контента...');
        await page.waitForTimeout(5000);
        
        // Прокручиваем страницу для загрузки дополнительных товаров
        console.log('Прокрутка страницы для загрузки товаров...');
        await page.evaluate(() => {
            window.scrollTo(0, document.body.scrollHeight);
        });
        
        await page.waitForTimeout(3000);
        
        // Пробуем извлечь данные напрямую из страницы, если API не найдено или не содержит товары
        let products = [];
        
        if (apiResponses.length > 0) {
            console.log(`Найдено ${apiResponses.length} API ответов`);
            
            // Обрабатываем найденные API ответы
            for (const apiResponse of apiResponses) {
                const productsFromApi = extractProductsFromAPI(apiResponse.data);
                if (productsFromApi.length > 0) {
                    console.log(`Извлечено ${productsFromApi.length} товаров из API`);
                    products = products.concat(productsFromApi);
                }
            }
        }
        
        // Если из API не получили товары, извлекаем из HTML
        if (products.length === 0) {
            console.log('Товары из API не получены, извлекаем данные из HTML...');
            products = await extractProductsFromHTML(page);
        }
        
        // Удаляем дубликаты
        const uniqueProducts = removeDuplicates(products);
        
        console.log(`Всего найдено уникальных товаров: ${uniqueProducts.length}`);
        
        // Сохраняем результаты
        await saveProductsToFile(uniqueProducts);
        
        console.log('Парсинг успешно завершен!');
        console.log('Данные сохранены в products-api.txt');
        
    } catch (error) {
        console.error('Ошибка при парсинге категории:', error);
        throw error;
    } finally {
        if (browser) {
            await browser.close();
        }
    }
}

function extractProductsFromAPI(data) {
    const products = [];
    
    try {
        // Пробуем разные структуры данных
        let items = [];
        
        if (data.products) {
            items = data.products;
        } else if (data.items) {
            items = data.items;
        } else if (data.data) {
            items = Array.isArray(data.data) ? data.data : data.data.products || data.data.items || [];
        } else if (Array.isArray(data)) {
            items = data;
        }
        
        for (const item of items) {
            const product = {
                name: item.name || item.title || item.product_name || '',
                url: item.url || item.link || item.product_url || '',
                rating: item.rating || item.stars || item.score || null,
                reviewCount: item.reviews_count || item.review_count || item.comments_count || null,
                price: item.price || item.current_price || item.price_current || null,
                salePrice: item.sale_price || item.discount_price || item.price_sale || null,
                oldPrice: item.old_price || item.price_old || item.price_before_discount || null,
                discount: item.discount || item.discount_percent || null
            };
            
            if (product.name) {
                products.push(product);
            }
        }
    } catch (error) {
        console.error('Ошибка при извлечении товаров из API:', error);
    }
    
    return products;
}

async function extractProductsFromHTML(page) {
    const products = await page.evaluate(() => {
        const productElements = document.querySelectorAll('.UiProductTileMain_root__Zk2eh, .CatalogPage_productTilesListing__rz6_a article, [class*="ProductTile"], [class*="product"]');
        const products = [];
        
        productElements.forEach(element => {
            try {
                // Извлечение названия
                let name = '';
                
                // Сначала пробуем найти ссылку на товар и взять ее текст
                const productLinkElement = element.querySelector('a[href*="/product/"]');
                if (productLinkElement) {
                    name = productLinkElement.textContent.trim();
                    // Если в ссылке только "Быстрый просмотр", ищем дальше
                    if (name.includes('Быстрый просмотр') || name.length < 5) {
                        name = '';
                    }
                }
                
                // Если не нашли в ссылке, ищем в заголовках
                if (!name) {
                    const titleSelectors = [
                        '.UiProductTileMain_title__link',
                        '[class*="title"]',
                        '[class*="name"]',
                        'h3', 'h4', 'h5'
                    ];
                    
                    for (const selector of titleSelectors) {
                        const nameElement = element.querySelector(selector);
                        if (nameElement) {
                            name = nameElement.textContent.trim();
                            if (name && name.length > 3 && !name.includes('Быстрый просмотр')) {
                                break;
                            }
                        }
                    }
                }
                
                // Последний вариант - ищем любой текст с длиной > 10 символов
                if (!name || name.includes('Быстрый просмотр')) {
                    const allText = element.textContent;
                    const words = allText.split(/\s+/);
                    const longWords = words.filter(word => word.length > 10);
                    if (longWords.length > 0) {
                        name = longWords[0];
                    }
                }
                
                // Извлечение ссылки
                let url = '';
                if (productLinkElement) {
                    url = productLinkElement.href;
                    if (!url.startsWith('http')) {
                        url = 'https://www.vprok.ru' + url;
                    }
                }
                
                // Извлечение цен - ищем более конкретные селекторы
                let price = null;
                let oldPrice = null;
                
                // Текущая цена
                const currentPriceSelectors = [
                    '.UiPriceBlock_root__price_current',
                    '[class*="price_current"]',
                    '[class*="current-price"]',
                    '[class*="price--current"]'
                ];
                
                for (const selector of currentPriceSelectors) {
                    const priceElement = element.querySelector(selector);
                    if (priceElement) {
                        const priceText = priceElement.textContent.trim();
                        const priceNumber = parseFloat(priceText.replace(/[^0-9.]/g, ''));
                        if (priceNumber && !isNaN(priceNumber)) {
                            price = priceNumber;
                            break;
                        }
                    }
                }
                
                // Старая цена
                const oldPriceSelectors = [
                    '.UiPriceBlock_root__price_old',
                    '[class*="price_old"]',
                    '[class*="old-price"]',
                    '[class*="price--old"]'
                ];
                
                for (const selector of oldPriceSelectors) {
                    const priceElement = element.querySelector(selector);
                    if (priceElement) {
                        const priceText = priceElement.textContent.trim();
                        const priceNumber = parseFloat(priceText.replace(/[^0-9.]/g, ''));
                        if (priceNumber && !isNaN(priceNumber)) {
                            oldPrice = priceNumber;
                            break;
                        }
                    }
                }
                
                // Если не нашли через специфичные селекторы, ищем общие
                if (!price) {
                    const priceElements = element.querySelectorAll('[class*="price"]');
                    priceElements.forEach(priceEl => {
                        const priceText = priceEl.textContent.trim();
                        const priceNumber = parseFloat(priceText.replace(/[^0-9.]/g, ''));
                        
                        if (priceNumber && !isNaN(priceNumber)) {
                            if (!price) {
                                price = priceNumber;
                            } else if (!oldPrice && priceNumber > price) {
                                oldPrice = priceNumber;
                            }
                        }
                    });
                }
                
                // Извлечение рейтинга
                let rating = null;
                const ratingSelectors = [
                    '.UiProductTileMain_rating__value',
                    '[class*="rating"]',
                    '[class*="stars"]'
                ];
                
                for (const selector of ratingSelectors) {
                    const ratingElement = element.querySelector(selector);
                    if (ratingElement) {
                        const ratingText = ratingElement.textContent.trim();
                        const ratingNumber = parseFloat(ratingText.replace(/[^0-9.]/g, ''));
                        if (ratingNumber && !isNaN(ratingNumber) && ratingNumber <= 5) {
                            rating = ratingNumber;
                            break;
                        }
                    }
                }
                
                // Извлечение количества отзывов
                let reviewCount = null;
                const reviewSelectors = [
                    '.UiProductTileMain_rating__reviews',
                    '[class*="review"]',
                    '[class*="comment"]',
                    '[class*="feedback"]'
                ];
                
                for (const selector of reviewSelectors) {
                    const reviewElement = element.querySelector(selector);
                    if (reviewElement) {
                        const reviewText = reviewElement.textContent.trim();
                        const reviewNumber = parseFloat(reviewText.replace(/[^0-9.]/g, ''));
                        if (reviewNumber && !isNaN(reviewNumber)) {
                            reviewCount = reviewNumber;
                            break;
                        }
                    }
                }
                
                // Если не нашли количество отзывов, ищем по тексту
                if (!reviewCount) {
                    const allText = element.textContent;
                    const reviewMatch = allText.match(/(\d+)\s*(отзыв|review|отзыва|отзывов)/i);
                    if (reviewMatch) {
                        reviewCount = parseInt(reviewMatch[1]);
                    }
                }
                
                if (name && url) {
                    const discount = oldPrice && price ? Math.round(((oldPrice - price) / oldPrice) * 100) : null;
                    
                    products.push({
                        name,
                        url,
                        rating,
                        reviewCount,
                        price,
                        salePrice: price,
                        oldPrice,
                        discount
                    });
                }
            } catch (error) {
                console.error('Ошибка извлечения товара:', error);
            }
        });
        
        return products;
    });
    
    return products;
}

function removeDuplicates(products) {
    const seen = new Set();
    return products.filter(product => {
        const key = product.url || product.name;
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}

async function saveProductsToFile(products) {
    let content = '';
    
    products.forEach((product, index) => {
        content += `Товар ${index + 1}:\n`;
        content += `Название товара: ${product.name}\n`;
        content += `Ссылка на страницу товара: ${product.url}\n`;
        content += `Рейтинг: ${product.rating || 'Не указан'}\n`;
        content += `Количество отзывов: ${product.reviewCount || 'Не указано'}\n`;
        content += `Цена: ${product.price || 'Не указана'}\n`;
        content += `Акционная цена: ${product.salePrice || 'Нет'}\n`;
        content += `Цена до акции: ${product.oldPrice || 'Нет'}\n`;
        content += `Размер скидки: ${product.discount ? product.discount + '%' : 'Нет'}\n`;
        content += '\n' + '='.repeat(50) + '\n\n';
    });
    
    fs.writeFileSync('products-api.txt', content, 'utf8');
    console.log(`Сохранено ${products.length} товаров в файл products-api.txt`);
}

// Проверка аргументов командной строки
const args = process.argv.slice(2);
if (args.length !== 1) {
    console.error('Использование: node api-parser.js <URL_категории>');
    console.error('Пример: node api-parser.js https://www.vprok.ru/catalog/7382/pomidory-i-ovoschnye-nabory');
    process.exit(1);
}

const categoryUrl = args[0];

// Запуск парсера
parseCategoryProducts(categoryUrl)
    .catch(error => {
        console.error('Критическая ошибка:', error);
        process.exit(1);
    });
