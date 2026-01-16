const puppeteer = require('puppeteer');

async function debugPageStructure(categoryUrl) {
    let browser;
    
    try {
        console.log(`Анализ структуры страницы: ${categoryUrl}`);
        
        browser = await puppeteer.launch({
            headless: false, // Показываем браузер для отладки
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        
        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36');
        
        // Переходим на страницу
        await page.goto(categoryUrl, { 
            waitUntil: 'networkidle2',
            timeout: 60000 
        });
        
        await page.waitForTimeout(5000);
        
        // Анализируем структуру страницы
        const pageStructure = await page.evaluate(() => {
            // Ищем все возможные контейнеры с товарами
            const productSelectors = [
                '[class*="product"]',
                '[class*="item"]',
                '[class*="card"]',
                '[class*="goods"]',
                '[data-testid*="product"]',
                '[data-testid*="item"]'
            ];
            
            const results = [];
            
            productSelectors.forEach(selector => {
                const elements = document.querySelectorAll(selector);
                if (elements.length > 0) {
                    results.push({
                        selector: selector,
                        count: elements.length,
                        sample: elements[0].outerHTML.substring(0, 500)
                    });
                }
            });
            
            // Ищем элементы с ценами
            const priceSelectors = [
                '[class*="price"]',
                '[data-testid*="price"]'
            ];
            
            const priceResults = [];
            priceSelectors.forEach(selector => {
                const elements = document.querySelectorAll(selector);
                if (elements.length > 0) {
                    priceResults.push({
                        selector: selector,
                        count: elements.length,
                        sample: elements[0].textContent
                    });
                }
            });
            
            // Ищем названия товаров
            const titleSelectors = [
                '[class*="title"]',
                '[class*="name"]',
                'h3', 'h4', 'h5'
            ];
            
            const titleResults = [];
            titleSelectors.forEach(selector => {
                const elements = document.querySelectorAll(selector);
                if (elements.length > 0) {
                    titleResults.push({
                        selector: selector,
                        count: elements.length,
                        sample: elements[0].textContent
                    });
                }
            });
            
            return {
                productContainers: results,
                priceElements: priceResults,
                titleElements: titleResults,
                pageTitle: document.title,
                totalElements: document.querySelectorAll('*').length
            };
        });
        
        console.log('Структура страницы:');
        console.log(JSON.stringify(pageStructure, null, 2));
        
        // Сохраняем результат в файл
        require('fs').writeFileSync('page-structure.json', JSON.stringify(pageStructure, null, 2));
        
        console.log('Анализ завершен. Результат сохранен в page-structure.json');
        console.log('Браузер остается открытым для визуального анализа...');
        
        // Ждем ручного закрытия
        await new Promise(resolve => {});
        
    } catch (error) {
        console.error('Ошибка при анализе:', error);
    } finally {
        if (browser) {
            await browser.close();
        }
    }
}

const args = process.argv.slice(2);
if (args.length !== 1) {
    console.error('Использование: node debug-parser.js <URL_категории>');
    process.exit(1);
}

debugPageStructure(args[0]);
