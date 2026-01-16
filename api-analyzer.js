const puppeteer = require('puppeteer');

async function analyzeAPIRequests(categoryUrl) {
    let browser;
    
    try {
        console.log(`Анализ API запросов для категории: ${categoryUrl}`);
        
        browser = await puppeteer.launch({
            headless: false, // Показываем браузер для визуального анализа
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        
        const page = await browser.newPage();
        
        // Включаем логирование сетевых запросов
        const apiRequests = [];
        
        page.on('request', request => {
            const url = request.url();
            
            // Ищем API запросы
            if (url.includes('api') || 
                url.includes('catalog') || 
                url.includes('products') || 
                url.includes('items') ||
                url.includes('search') ||
                url.includes('vprok.ru')) {
                
                apiRequests.push({
                    url: url,
                    method: request.method(),
                    headers: request.headers(),
                    postData: request.postData()
                });
                
                console.log(`API Request: ${request.method()} ${url}`);
            }
        });
        
        page.on('response', response => {
            const url = response.url();
            
            if (url.includes('api') || 
                url.includes('catalog') || 
                url.includes('products') || 
                url.includes('items') ||
                url.includes('search')) {
                
                console.log(`API Response: ${response.status()} ${url}`);
                
                // Сохраняем содержимое ответа для анализа
                response.text().then(body => {
                    if (body && body.length > 0) {
                        console.log(`Response body preview: ${body.substring(0, 200)}...`);
                        
                        // Проверяем, содержит ли ответ данные о товарах
                        if (body.includes('price') || body.includes('product') || body.includes('item')) {
                            console.log('=== НАЙДЕН API С ДАННЫМИ О ТОВАРАХ ===');
                            console.log(`URL: ${url}`);
                            console.log(`Method: ${response.request().method()}`);
                            console.log(`Status: ${response.status()}`);
                            
                            // Сохраняем полный ответ в файл для анализа
                            require('fs').writeFileSync(`api-response-${Date.now()}.json`, body);
                        }
                    }
                }).catch(err => console.log('Error reading response body:', err.message));
            }
        });
        
        // Переходим на страницу категории
        await page.goto(categoryUrl, { waitUntil: 'networkidle2' });
        
        // Ждем загрузки контента
        await page.waitForTimeout(5000);
        
        // Прокручиваем страницу для загрузки дополнительных товаров
        await page.evaluate(() => {
            window.scrollTo(0, document.body.scrollHeight);
        });
        
        await page.waitForTimeout(3000);
        
        console.log(`Всего найдено API запросов: ${apiRequests.length}`);
        
        // Сохраняем все найденные API запросы
        require('fs').writeFileSync('api-requests.json', JSON.stringify(apiRequests, null, 2));
        
        console.log('API запросы сохранены в api-requests.json');
        console.log('Ответы API сохранены в файлах api-response-*.json');
        
        // Оставляем браузер открытым для ручного анализа
        console.log('Браузер остается открытым для ручного анализа...');
        console.log('Нажмите Ctrl+C для завершения');
        
        // Ждем ручного закрытия
        await new Promise(resolve => {});
        
    } catch (error) {
        console.error('Ошибка при анализе API:', error);
    } finally {
        if (browser) {
            await browser.close();
        }
    }
}

// Проверка аргументов командной строки
const args = process.argv.slice(2);
if (args.length !== 1) {
    console.error('Использование: node api-analyzer.js <URL_категории>');
    console.error('Пример: node api-analyzer.js https://www.vprok.ru/catalog/7382/pomidory-i-ovoschnye-nabory');
    process.exit(1);
}

const categoryUrl = args[0];
analyzeAPIRequests(categoryUrl);
