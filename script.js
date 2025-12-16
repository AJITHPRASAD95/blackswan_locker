// Global variables
let currentPhoneNumber = '';
let currentStoreId = '8168';
let resendCountdown = 30;
let resendTimer = null;
let lockerTimer = null;
let lockerOpenTime = 10;

// DOM Elements
let phoneSection, otpSection, lockerSection, statusBadge, statusText;
let requestOtpForm, verifyOtpForm, phoneNumberInput;
let otpDigits, requestOtpBtn, verifyOtpBtn, resendOtpBtn;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    console.log('Sparkle Locker System initialized');
    initializeElements();
    setupEventListeners();
    updateStatus('info', 'Enter your mobile number');
});

function initializeElements() {
    phoneSection = document.getElementById('phoneSection');
    otpSection = document.getElementById('otpSection');
    lockerSection = document.getElementById('lockerSection');
    statusBadge = document.getElementById('statusBadge');
    statusText = document.getElementById('statusText');
    
    requestOtpForm = document.getElementById('requestOtpForm');
    verifyOtpForm = document.getElementById('verifyOtpForm');
    phoneNumberInput = document.getElementById('phoneNumber');
    otpDigits = document.querySelectorAll('.otp-digit');
    requestOtpBtn = document.getElementById('requestOtpBtn');
    verifyOtpBtn = document.getElementById('verifyOtpBtn');
    resendOtpBtn = document.getElementById('resendOtp');
}

function setupEventListeners() {
    // OTP digits handling
    otpDigits.forEach((digit, index) => {
        digit.addEventListener('input', (e) => handleOtpInput(e, index));
        digit.addEventListener('keydown', (e) => handleOtpKeydown(e, index));
        digit.addEventListener('paste', (e) => handleOtpPaste(e));
    });
    
    // Forms
    requestOtpForm.addEventListener('submit', handleRequestOtp);
    verifyOtpForm.addEventListener('submit', handleVerifyOtp);
    resendOtpBtn.addEventListener('click', handleResendOtp);
}

// OTP Input Handlers
function handleOtpInput(e, index) {
    const value = e.target.value;
    
    if (!/^\d*$/.test(value)) {
        e.target.value = '';
        return;
    }
    
    if (value) {
        e.target.classList.add('filled');
        if (index < otpDigits.length - 1) {
            otpDigits[index + 1].focus();
        }
    } else {
        e.target.classList.remove('filled');
    }
    
    // Auto-submit
    const allFilled = Array.from(otpDigits).every(d => d.value.length === 1);
    if (allFilled) {
        setTimeout(() => verifyOtpForm.dispatchEvent(new Event('submit')), 300);
    }
}

function handleOtpKeydown(e, index) {
    if (e.key === 'Backspace' && !e.target.value && index > 0) {
        otpDigits[index - 1].focus();
        otpDigits[index - 1].value = '';
        otpDigits[index - 1].classList.remove('filled');
    }
    
    if (e.key === 'ArrowLeft' && index > 0) otpDigits[index - 1].focus();
    if (e.key === 'ArrowRight' && index < otpDigits.length - 1) otpDigits[index + 1].focus();
}

function handleOtpPaste(e) {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').slice(0, 5);
    
    if (/^\d+$/.test(pastedData)) {
        pastedData.split('').forEach((char, i) => {
            if (i < otpDigits.length) {
                otpDigits[i].value = char;
                otpDigits[i].classList.add('filled');
            }
        });
        
        const lastIndex = Math.min(pastedData.length - 1, otpDigits.length - 1);
        otpDigits[lastIndex].focus();
        
        if (pastedData.length === 5) {
            setTimeout(() => verifyOtpForm.dispatchEvent(new Event('submit')), 300);
        }
    }
}

// Request OTP
async function handleRequestOtp(e) {
    e.preventDefault();
    
    const phoneNumber = phoneNumberInput.value.trim();
    const storeId = '8168';
    
    if (!/^\d{10}$/.test(phoneNumber)) {
        updateStatus('error', 'Please enter a valid 10-digit mobile number');
        return;
    }
    
    currentPhoneNumber = phoneNumber;
    currentStoreId = storeId;
    
    setButtonLoading(requestOtpBtn, true);
    updateStatus('info', 'Sending security code...');
    
    try {
        const response = await fetch('/api/request-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phoneNumber, storeId })
        });
        
        const data = await response.json();
        
        if (data.success) {
            updateStatus('success', 'Code sent to your mobile!');
            
            setTimeout(() => {
                switchSection(phoneSection, otpSection);
                updateOtpPhone(phoneNumber);
                if (otpDigits.length > 0) otpDigits[0].focus();
                startResendTimer();
            }, 1000);
        } else {
            updateStatus('error', data.message || 'Failed to send code');
        }
    } catch (error) {
        console.error('Error:', error);
        updateStatus('error', 'Network error. Please try again.');
    } finally {
        setButtonLoading(requestOtpBtn, false);
    }
}

// Verify OTP
async function handleVerifyOtp(e) {
    e.preventDefault();
    
    const otp = Array.from(otpDigits).map(d => d.value).join('');
    
    if (otp.length !== 5) {
        updateStatus('error', 'Please enter complete 5-digit code');
        return;
    }
    
    setButtonLoading(verifyOtpBtn, true);
    updateStatus('info', 'Verifying code...');
    
    try {
        const response = await fetch('/api/verify-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                phoneNumber: currentPhoneNumber,
                otp: otp,
                storeId: currentStoreId
            })
        });
        
        const data = await response.json();
        
        if (data.success) {
            updateStatus('success', 'Code verified! Opening locker...');
            
            if (resendTimer) clearInterval(resendTimer);
            
            setTimeout(() => {
                showLockerUI(data.lockerId);
            }, 1000);
        } else {
            updateStatus('error', data.message || 'Invalid code. Please try again.');
            clearOtpDigits();
        }
    } catch (error) {
        console.error('Error:', error);
        updateStatus('error', 'Network error. Please try again.');
    } finally {
        setButtonLoading(verifyOtpBtn, false);
    }
}

// Resend OTP
async function handleResendOtp() {
    if (resendOtpBtn.disabled) return;
    
    setButtonLoading(resendOtpBtn, true);
    updateStatus('info', 'Resending code...');
    
    try {
        const response = await fetch('/api/request-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                phoneNumber: currentPhoneNumber,
                storeId: currentStoreId
            })
        });
        
        const data = await response.json();
        
        if (data.success) {
            updateStatus('success', 'New code sent!');
            startResendTimer();
            clearOtpDigits();
        } else {
            updateStatus('error', data.message || 'Failed to resend code');
        }
    } catch (error) {
        console.error('Error:', error);
        updateStatus('error', 'Network error. Please try again.');
    } finally {
        setButtonLoading(resendOtpBtn, false);
    }
}

// Show Locker UI
function showLockerUI(lockerId) {
    switchSection(otpSection, lockerSection);
    
    const locker3d = document.getElementById('locker3d');
    const statusIcon = document.getElementById('statusIconAnimated');
    const statusTitle = document.getElementById('statusTitle');
    const statusMessage = document.getElementById('statusMessage');
    const timerWrapper = document.getElementById('timerWrapper');
    const lockerDetails = document.getElementById('lockerDetails');
    const closeBtn = document.getElementById('closeBtn');
    
    // Update locker info
    document.getElementById('lockerIdValue').textContent = lockerId || 'LOCKER-42';
    document.getElementById('phoneValue').textContent = `+91 ${currentPhoneNumber}`;
    
    // Animate locker opening
    setTimeout(() => {
        locker3d.classList.add('open');
        statusIcon.textContent = '🔓';
        statusTitle.textContent = 'Locker Opened!';
        statusMessage.textContent = 'Access your items now';
        
        setTimeout(() => {
            timerWrapper.classList.add('active');
            lockerDetails.classList.add('active');
            startLockerTimer();
        }, 1000);
    }, 500);
}

// Start Locker Timer
function startLockerTimer() {
    let timeLeft = lockerOpenTime;
    const timerValue = document.getElementById('timerValue');
    const timerCircle = document.getElementById('timerCircle');
    const circumference = 283;
    
    timerValue.textContent = timeLeft;
    
    lockerTimer = setInterval(() => {
        timeLeft--;
        timerValue.textContent = timeLeft;
        
        const offset = circumference - (timeLeft / lockerOpenTime) * circumference;
        timerCircle.style.strokeDashoffset = offset;
        
        if (timeLeft <= 0) {
            clearInterval(lockerTimer);
            closeLocker();
        }
    }, 1000);
}

// Close Locker
function closeLocker() {
    const locker3d = document.getElementById('locker3d');
    const statusIcon = document.getElementById('statusIconAnimated');
    const statusTitle = document.getElementById('statusTitle');
    const statusMessage = document.getElementById('statusMessage');
    const closeBtn = document.getElementById('closeBtn');
    
    locker3d.classList.remove('open');
    statusIcon.textContent = '🔒';
    statusTitle.textContent = 'Locker Closed';
    statusMessage.textContent = 'Thank you for using Sparkle Lockers!';
    
    setTimeout(() => {
        closeBtn.classList.add('active');
    }, 1000);
}

// Start Resend Timer
function startResendTimer() {
    resendCountdown = 30;
    resendOtpBtn.disabled = true;
    resendOtpBtn.classList.add('countdown');
    
    resendTimer = setInterval(() => {
        resendCountdown--;
        document.getElementById('countdown').textContent = resendCountdown;
        
        if (resendCountdown <= 0) {
            clearInterval(resendTimer);
            resendOtpBtn.disabled = false;
            resendOtpBtn.classList.remove('countdown');
        }
    }, 1000);
}

// UI Helpers
function switchSection(fromSection, toSection) {
    fromSection.classList.remove('active');
    setTimeout(() => {
        toSection.classList.add('active');
    }, 100);
}

function updateStatus(type, message) {
    statusBadge.className = `status-badge ${type}`;
    statusText.textContent = message;
}

function updateOtpPhone(phoneNumber) {
    const masked = `+91 ${'*'.repeat(6)}${phoneNumber.slice(-4)}`;
    document.getElementById('otpPhone').textContent = `Sent to ${masked}`;
}

function setButtonLoading(button, isLoading) {
    if (isLoading) {
        button.classList.add('loading');
        button.disabled = true;
    } else {
        button.classList.remove('loading');
        button.disabled = false;
    }
}

function clearOtpDigits() {
    otpDigits.forEach(digit => {
        digit.value = '';
        digit.classList.remove('filled');
    });
    if (otpDigits.length > 0) otpDigits[0].focus();
}

// Go Back
function goBack() {
    if (resendTimer) clearInterval(resendTimer);
    switchSection(otpSection, phoneSection);
    clearOtpDigits();
    updateStatus('info', 'Enter your mobile number');
}

// Reset App
function resetApp() {
    if (lockerTimer) clearInterval(lockerTimer);
    if (resendTimer) clearInterval(resendTimer);
    
    switchSection(lockerSection, phoneSection);
    phoneNumberInput.value = '';
    clearOtpDigits();
    
    // Reset locker
    const locker3d = document.getElementById('locker3d');
    const timerWrapper = document.getElementById('timerWrapper');
    const lockerDetails = document.getElementById('lockerDetails');
    const closeBtn = document.getElementById('closeBtn');
    
    locker3d.classList.remove('open');
    timerWrapper.classList.remove('active');
    lockerDetails.classList.remove('active');
    closeBtn.classList.remove('active');
    
    currentPhoneNumber = '';
    currentStoreId = '8168';
    
    updateStatus('info', 'Enter your mobile number');
}