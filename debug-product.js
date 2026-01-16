const puppeteer = require('puppeteer');

async function debugProductPage(url) {
    let browser;
    
    try {
        browser = await puppeteer.launch({
            headless: false,
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        
        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36');
        
        await page.goto(url, { waitUntil: 'networkidle2' });
        await page.waitForTimeout(3000);
        
        const analysis = await page.evaluate(() => {
            // Ищем все элементы с ценами
            const priceElements = document.querySelectorAll('[class*="price"], [data-testid*="price"]');
            const prices = [];
            
            priceElements.forEach(el => {
                prices.push({
                    className: el.className,
                    text: el.textContent.trim(),
                    innerHTML: el.innerHTML.substring(0, 200)
                });
            });
            
            // Ищем элементы с рейтингами
            const ratingElements = document.querySelectorAll('[class*="rating"], [class*="stars"], [data-testid*="rating"]');
            const ratings = [];
            
            ratingElements.forEach(el => {
                ratings.push({
                    className: el.className,
                    text: el.textContent.trim(),
                    innerHTML: el.innerHTML.substring(0, 200),
                    attributes: {
                        rating: el.getAttribute('data-rating'),
                        value: el.getAttribute('data-value'),
                        ariaLabel: el.getAttribute('aria-label')
                    }
                });
            });
            
            // Ищем элементы с отзывами
            const reviewElements = document.querySelectorAll('[class*="review"], [class*="comment"], [class*="feedback"]');
            const reviews = [];
            
            reviewElements.forEach(el => {
                reviews.push({
                    className: el.className,
                    text: el.textContent.trim(),
                    innerHTML: el.innerHTML.substring(0, 200)
                });
            });
            
            return {
                prices,
                ratings,
                reviews,
                pageTitle: document.title
            };
        });
        
        console.log('Анализ цен:');
        console.log(JSON.stringify(analysis.prices, null, 2));
        
        console.log('\nАнализ рейтингов:');
        console.log(JSON.stringify(analysis.ratings, null, 2));
        
        console.log('\nАнализ отзывов:');
        console.log(JSON.stringify(analysis.reviews, null, 2));
        
        require('fs').writeFileSync('product-analysis.json', JSON.stringify(analysis, null, 2));
        
        console.log('\nБраузер остается открытым для анализа...');
        await new Promise(resolve => {});
        
    } catch (error) {
        console.error('Ошибка:', error);
    } finally {
        if (browser) {
            await browser.close();
        }
    }
}

debugProductPage("https://www.vprok.ru/product/domik-v-derevne-dom-v-der-moloko-ster-3-2-950g--309202");
