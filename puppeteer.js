const puppeteer = require('puppeteer');
const fs = require('fs');

async function parseProductPage(url, region) {
    let browser;
    
    try {
        console.log(`Запуск парсера для URL: ${url}, регион: ${region}`);
        
        // Запуск браузера
        browser = await puppeteer.launch({
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        
        const page = await browser.newPage();
        
        // Установка viewport для полного скриншота
        await page.setViewport({ width: 1920, height: 1080 });
        
        // Переход на страницу
        await page.goto(url, { waitUntil: 'networkidle2' });
        
        // Выбор региона
        await selectRegion(page, region);
        
        // Ожидание загрузки контента
        await page.waitForTimeout(3000);
        
        // Извлечение данных о товаре
        const productData = await extractProductData(page);
        
        // Создание скриншота
        await page.screenshot({ 
            path: 'screenshot.jpg', 
            fullPage: true 
        });
        
        // Сохранение данных в файл
        await saveProductData(productData);
        
        console.log('Парсинг успешно завершен!');
        console.log('Данные сохранены в product.txt');
        console.log('Скриншот сохранен в screenshot.jpg');
        
    } catch (error) {
        console.error('Ошибка при парсинге:', error);
        throw error;
    } finally {
        if (browser) {
            await browser.close();
        }
    }
}

async function selectRegion(page, region) {
    console.log(`Выбор региона: ${region}`);
    
    try {
        // Клик на кнопку выбора региона (обычно в хедере)
        await page.waitForSelector('[data-testid="region-selector"], .region-selector, .geo-link, .location-selector', { timeout: 10000 });
        
        // Пробуем разные селекторы для кнопки региона
        const regionSelectors = [
            '[data-testid="region-selector"]',
            '.region-selector',
            '.geo-link',
            '.location-selector',
            '.header__location',
            '.city-selector'
        ];
        
        let regionButton = null;
        for (const selector of regionSelectors) {
            try {
                await page.waitForSelector(selector, { timeout: 2000 });
                regionButton = await page.$(selector);
                if (regionButton) {
                    console.log(`Найден селектор региона: ${selector}`);
                    break;
                }
            } catch (e) {
                continue;
            }
        }
        
        if (regionButton) {
            await regionButton.click();
            
            // Ожидание открытия модального окна с выбором региона
            await page.waitForTimeout(1000);
            
            // Поиск поля ввода региона
            const inputSelectors = [
                'input[placeholder*="город"]',
                'input[placeholder*="регион"]',
                '.search-input input',
                '.region-search input',
                '[data-testid="region-search"]'
            ];
            
            for (const inputSelector of inputSelectors) {
                try {
                    await page.waitForSelector(inputSelector, { timeout: 2000 });
                    await page.type(inputSelector, region);
                    await page.waitForTimeout(1000);
                    break;
                } catch (e) {
                    continue;
                }
            }
            
            // Поиск и клик по нужному региону в выпадающем списке
            const regionOptionSelectors = [
                `.region-item:contains("${region}")`,
                `.city-item:contains("${region}")`,
                `.location-item:contains("${region}")`,
                '[data-testid="region-item"]'
            ];
            
            for (const optionSelector of regionOptionSelectors) {
                try {
                    await page.waitForSelector(optionSelector, { timeout: 2000 });
                    const options = await page.$$(optionSelector);
                    
                    for (const option of options) {
                        const text = await page.evaluate(el => el.textContent, option);
                        if (text && text.toLowerCase().includes(region.toLowerCase())) {
                            await option.click();
                            console.log(`Выбран регион: ${text}`);
                            await page.waitForTimeout(2000);
                            return;
                        }
                    }
                } catch (e) {
                    continue;
                }
            }
            
            // Если не нашли в выпадающем списке, пробуем кликнуть на первый вариант
            try {
                const firstOption = await page.$('.region-item, .city-item, .location-item');
                if (firstOption) {
                    await firstOption.click();
                    await page.waitForTimeout(2000);
                }
            } catch (e) {
                console.log('Не удалось выбрать регион, продолжаем без выбора');
            }
        } else {
            console.log('Кнопка выбора региона не найдена, продолжаем без выбора региона');
        }
    } catch (error) {
        console.log('Ошибка при выборе региона:', error.message);
        console.log('Продолжаем без выбора региона');
    }
}

async function extractProductData(page) {
    console.log('Извлечение данных о товаре...');
    
    const data = await page.evaluate(() => {
        // Функция для извлечения текста из элемента
        const getText = (selector) => {
            const element = document.querySelector(selector);
            return element ? element.textContent.trim() : null;
        };
        
        // Функция для извлечения числа из текста
        const extractNumber = (text) => {
            if (!text) return null;
            const match = text.match(/[\d.,]+/);
            return match ? parseFloat(match[0].replace(',', '.')) : null;
        };
        
        // Извлечение цен
        let price = null;
        let priceOld = null;
        
        // Пробуем разные селекторы для цен
        const priceSelectors = [
            '.Price_role_discount__l_tpE', // Акционная цена
            '.Price_role_regular__X6X4D', // Обычная цена
            '.price-current',
            '.price__current',
            '[data-testid="price-current"]',
            '.product-price-current',
            '.current-price',
            '.price-value'
        ];
        
        const priceOldSelectors = [
            '.Price_role_old__r1uT1', // Старая цена
            '.price-old',
            '.price__old',
            '[data-testid="price-old"]',
            '.product-price-old',
            '.old-price',
            '.price-before-discount'
        ];
        
        // Извлечение текущей цены
        for (const selector of priceSelectors) {
            const priceText = getText(selector);
            if (priceText) {
                price = extractNumber(priceText);
                break;
            }
        }
        
        // Извлечение старой цены
        for (const selector of priceOldSelectors) {
            const priceText = getText(selector);
            if (priceText) {
                priceOld = extractNumber(priceText);
                break;
            }
        }
        
        // Если не нашли цены, пробуем более общие подходы
        if (!price) {
            const priceElements = document.querySelectorAll('[class*="price"], [data-testid*="price"]');
            for (const element of priceElements) {
                const text = element.textContent.trim();
                const number = extractNumber(text);
                if (number && number > 0) {
                    if (!price) {
                        price = number;
                    } else if (!priceOld && number > price) {
                        priceOld = number;
                    }
                }
            }
        }
        
        // Извлечение рейтинга
        let rating = null;
        const ratingSelectors = [
            '.Summary_title__lRoWU', // Рейтинг товара
            '.rating-value',
            '.rating__value',
            '[data-testid="rating"]',
            '.product-rating',
            '.stars-rating',
            '.rating-score'
        ];
        
        for (const selector of ratingSelectors) {
            const ratingText = getText(selector);
            if (ratingText) {
                const ratingNumber = extractNumber(ratingText);
                if (ratingNumber && ratingNumber >= 0 && ratingNumber <= 5) {
                    rating = ratingNumber;
                    break;
                }
            }
        }
        
        // Если не нашли рейтинг, пробуем найти в атрибутах
        if (!rating) {
            const ratingElements = document.querySelectorAll('[class*="rating"], [data-testid*="rating"]');
            for (const element of ratingElements) {
                const ratingValue = element.getAttribute('data-rating') || 
                                  element.getAttribute('aria-label');
                if (ratingValue) {
                    const ratingNumber = extractNumber(ratingValue);
                    if (ratingNumber && ratingNumber >= 0 && ratingNumber <= 5) {
                        rating = ratingNumber;
                        break;
                    }
                }
            }
        }
        
        // Извлечение количества отзывов
        let reviewCount = null;
        const reviewSelectors = [
            '.ActionsRow_reviewsWrapper__D7I6c', // Обертка с отзывами
            '.reviews-count',
            '.reviews__count',
            '[data-testid="reviews-count"]',
            '.product-reviews-count',
            '.review-count',
            '.comments-count'
        ];
        
        for (const selector of reviewSelectors) {
            const reviewText = getText(selector);
            if (reviewText) {
                console.log(`Найден текст отзывов: "${reviewText}"`);
                
                // Ищем шаблон "рейтинг.число отзывов"
                const reviewMatch = reviewText.match(/\d+\.\d+(\d+)\s+отзыв/);
                if (reviewMatch) {
                    const reviewNumber = parseInt(reviewMatch[1]);
                    if (reviewNumber >= 0 && reviewNumber < 100000) {
                        reviewCount = reviewNumber;
                        console.log(`Извлечено количество отзывов: ${reviewCount}`);
                        break;
                    }
                }
                
                // Если не сработало, пробуем обычный шаблон
                if (!reviewCount) {
                    const simpleMatch = reviewText.match(/(\d{1,6})\s+отзыв/);
                    if (simpleMatch) {
                        const reviewNumber = parseInt(simpleMatch[1]);
                        if (reviewNumber >= 0 && reviewNumber < 100000) {
                            reviewCount = reviewNumber;
                            console.log(`Извлечено количество отзывов (простой): ${reviewCount}`);
                            break;
                        }
                    }
                }
            }
        }
        
        // Если не нашли количество отзывов, ищем по тексту "отзыв"
        if (!reviewCount) {
            const allElements = document.querySelectorAll('*');
            for (const element of allElements) {
                const text = element.textContent.trim();
                if (text.toLowerCase().includes('отзыв') || text.toLowerCase().includes('review')) {
                    const number = extractNumber(text);
                    if (number && number >= 0) {
                        reviewCount = number;
                        break;
                    }
                }
            }
        }
        
        return {
            price,
            priceOld,
            rating,
            reviewCount
        };
    });
    
    console.log('Извлеченные данные:', data);
    return data;
}

async function saveProductData(data) {
    const content = `price=${data.price || ''}\npriceOld=${data.priceOld || ''}\nrating=${data.rating || ''}\nreviewCount=${data.reviewCount || ''}\n`;
    
    fs.writeFileSync('product.txt', content, 'utf8');
    console.log('Данные сохранены в product.txt');
}

// Проверка аргументов командной строки
const args = process.argv.slice(2);
if (args.length !== 2) {
    console.error('Использование: node puppeteer.js <URL> <Регион>');
    console.error('Пример: node puppeteer.js https://www.vprok.ru/product/... "Санкт-Петербург и область"');
    process.exit(1);
}

const [url, region] = args;

// Запуск парсера
parseProductPage(url, region)
    .catch(error => {
        console.error('Критическая ошибка:', error);
        process.exit(1);
    });
