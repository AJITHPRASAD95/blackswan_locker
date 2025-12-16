require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const fetch = require('node-fetch');
const path = require('path');

const app = express();
const PORT = 5000;
const API_BASE_URL = 'https://support.fabklean.com/api';
const API_TOKEN = process.env.API_TOKEN;

// Store OTP codes temporarily for verification
const otpStore = {};

// Middleware
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, '.'))); 

// CORS headers
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    next();
});

// --- 1. Route to Request/Generate OTP ---
app.post('/api/request-otp', async (req, res) => {
    console.log('\n=== OTP REQUEST ===');
    console.log('Request Body:', req.body);
    
    const { phoneNumber, storeId } = req.body;
    
    // Validation
    if (!phoneNumber || !storeId) {
        console.log('❌ Missing required fields');
        return res.status(400).json({ 
            success: false, 
            message: 'Phone number and Store ID are required' 
        });
    }

    if (!/^\d{10}$/.test(phoneNumber)) {
        console.log('❌ Invalid phone number format');
        return res.status(400).json({ 
            success: false, 
            message: 'Phone number must be 10 digits' 
        });
    }
    
    const websiteContext = `W${storeId}`;
    const otpUrl = `${API_BASE_URL}/userInfos/otp/receive?storeId=${storeId}`;
    
    const payload = {
        "countryCode": "+91",
        "phoneNumber": phoneNumber,
        "source": websiteContext,
        "contextId": storeId
    };
    
    console.log('URL:', otpUrl);
    console.log('Payload:', JSON.stringify(payload, null, 2));

    try {
        console.log('📤 Sending OTP request...');
        
        const apiResponse = await fetch(otpUrl, {
            method: 'POST',
            headers: {
                'Accept': 'application/json',
                'Authorization': `ApiToken ${API_TOKEN}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        console.log('Response Status:', apiResponse.status);
        const data = await apiResponse.json();
        console.log('Response Data:', JSON.stringify(data, null, 2));

        if (data.exception) {
            console.log('❌ Exception:', data.message);
            return res.status(401).json({ 
                success: false, 
                message: 'OTP API error. Please contact Fabklean support.'
            });
        }

        if (data.verificationCode) {
            console.log('✅ OTP sent successfully!');
            console.log('Verification Code:', data.verificationCode);
            
            // Store OTP for later verification (with 5 minute expiry)
            const otpKey = `${phoneNumber}-${storeId}`;
            otpStore[otpKey] = {
                code: data.verificationCode,
                userInfoId: data.existingUserInfoId,
                timestamp: Date.now(),
                expiresIn: 5 * 60 * 1000 // 5 minutes
            };
            
            console.log('💾 Stored OTP for verification:', otpKey);
            
            // Clean up old OTPs
            cleanupExpiredOTPs();
            
            return res.json({ 
                success: true, 
                message: 'OTP sent successfully to your mobile.',
                // Don't send verificationCode in production!
                // verificationCode: data.verificationCode, // For testing only
                userInfoId: data.existingUserInfoId
            });
        }
        
        console.log('❌ No verification code received');
        return res.status(400).json({ 
            success: false, 
            message: data.message || 'Failed to send OTP'
        });

    } catch (error) {
        console.error('❌ Server Error:', error.message);
        return res.status(500).json({ 
            success: false, 
            message: 'Server error during OTP request.',
            error: error.message
        });
    }
});

// --- 2. Route to Verify OTP (Server-side verification) ---
app.post('/api/verify-otp', async (req, res) => {
    console.log('\n=== OTP VERIFICATION ===');
    console.log('Request Body:', req.body);
    
    const { phoneNumber, otp, storeId } = req.body;
    
    // Validation
    if (!phoneNumber || !otp || !storeId) {
        console.log('❌ Missing required fields');
        return res.status(400).json({ 
            success: false, 
            message: 'Phone number, OTP, and Store ID are required' 
        });
    }

    if (!/^\d{5}$/.test(otp)) {
        console.log('❌ Invalid OTP format');
        return res.status(400).json({ 
            success: false, 
            message: 'OTP must be 5 digits' 
        });
    }
    
    // Check against stored OTP
    const otpKey = `${phoneNumber}-${storeId}`;
    const storedOTP = otpStore[otpKey];
    
    console.log('🔍 Checking OTP...');
    console.log('OTP Key:', otpKey);
    console.log('User entered:', otp);
    console.log('Stored OTP:', storedOTP ? storedOTP.code : 'NOT FOUND');
    
    if (!storedOTP) {
        console.log('❌ No OTP found for this phone number');
        return res.status(400).json({ 
            success: false, 
            message: 'No OTP request found. Please request OTP first.'
        });
    }
    
    // Check if expired
    const now = Date.now();
    const age = now - storedOTP.timestamp;
    if (age > storedOTP.expiresIn) {
        console.log('❌ OTP expired');
        delete otpStore[otpKey];
        return res.status(400).json({ 
            success: false, 
            message: 'OTP has expired. Please request a new one.'
        });
    }
    
    // Verify OTP
    if (otp === storedOTP.code) {
        console.log('✅ OTP verified successfully!');
        
        // Clear used OTP
        delete otpStore[otpKey];
        
        // Generate locker ID
        const lockerId = `LOCKER-${Math.floor(Math.random() * 100) + 1}`;
        
        console.log('🔓 Opening locker:', lockerId);
        console.log('👤 User Info ID:', storedOTP.userInfoId);
        
        return res.json({ 
            success: true, 
            message: 'Verification successful! Locker is now open.',
            lockerId: lockerId,
            userInfoId: storedOTP.userInfoId
        });
    } else {
        console.log('❌ OTP mismatch');
        console.log('Expected:', storedOTP.code);
        console.log('Received:', otp);
        
        return res.status(401).json({ 
            success: false, 
            message: 'Invalid OTP code. Please try again.'
        });
    }
});

// Helper: Clean up expired OTPs
function cleanupExpiredOTPs() {
    const now = Date.now();
    let cleaned = 0;
    
    for (const key in otpStore) {
        const otp = otpStore[key];
        const age = now - otp.timestamp;
        if (age > otp.expiresIn) {
            delete otpStore[key];
            cleaned++;
        }
    }
    
    if (cleaned > 0) {
        console.log(`🧹 Cleaned up ${cleaned} expired OTP(s)`);
    }
}

// Health check
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'OK',
        apiToken: API_TOKEN ? 'Configured' : 'Missing',
        activeOTPs: Object.keys(otpStore).length,
        timestamp: new Date().toISOString()
    });
});

// Start server
app.listen(PORT, () => {
    console.log('\n╔════════════════════════════════════════════╗');
    console.log('║   Smart Laundry Locker System Started    ║');
    console.log('╚════════════════════════════════════════════╝\n');
    console.log(`🌐 Server URL: http://localhost:${PORT}`);
    console.log(`📱 Open: http://localhost:${PORT}/index.html`);
    console.log(`🔑 API Token: ${API_TOKEN ? '✅ Loaded' : '❌ MISSING!'}`);
    console.log(`🔧 Health Check: http://localhost:${PORT}/api/health`);
    console.log('\n💡 Using server-side OTP verification...');
    console.log('   (Bypassing Fabklean\'s broken verify endpoint)\n');
});