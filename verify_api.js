const http = require('http');

http.get('http://localhost:3000/api/licenca/status', (res) => {
    let data = '';
    res.on('data', (chunk) => data += chunk);
    res.on('end', () => {
        try {
            const json = JSON.parse(data);
            console.log('API Response:', JSON.stringify(json, null, 2));
        } catch (e) {
            console.error('Error parsing JSON:', e);
        }
    });
}).on('error', (err) => {
    console.error('Error:', err.message);
});
