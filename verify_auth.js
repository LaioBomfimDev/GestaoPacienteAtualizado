const http = require('http');
const fs = require('fs');

const postData = JSON.stringify({
    'username': 'admMaster',
    'password': 'L@iolindo10*'
});

const options = {
    hostname: 'localhost',
    port: 3000,
    path: '/api/auth/login',
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
    }
};

const req = http.request(options, (res) => {
    let data = '';
    res.on('data', (chunk) => {
        data += chunk;
    });
    res.on('end', () => {
        const result = `Status: ${res.statusCode}\nResponse: ${data}\n`;
        fs.writeFileSync('auth_test_result_node.txt', result);
        if (res.statusCode === 200) {
            fs.appendFileSync('auth_test_result_node.txt', "RESULT: SUCCESS");
        } else {
            fs.appendFileSync('auth_test_result_node.txt', "RESULT: FAILURE");
        }
    });
});

req.on('error', (e) => {
    fs.writeFileSync('auth_test_result_node.txt', `Error: ${e.message}`);
});

req.write(postData);
req.end();
