// Global variables
let currentPhoneNumber = '';
let currentStoreId = '';
let resendCountdown = 30;
let resendTimer = null;
let lockerTimer = null;
let lockerOpenTime = 10; // 10 seconds

// DOM Elements
const phoneSection = document.getElementById('phoneSection');
const otpSection = document.getElementById('otpSection');
const lockerSection = document.getElementById('lockerSection');
const statusMessage = document.getElementById('statusMessage');
const statusText = document.getElementById('statusText');

const requestOtpForm = document.getElementById('requestOtpForm');
const verifyOtpForm = document.getElementById('verifyOtpForm');
const phoneNumberInput = document.getElementById('phoneNumber');
const storeIdInput = document.getElementById('storeId');
const otpBoxes = document.querySelectorAll('.otp-box');
const requestOtpBtn = document.getElementById('requestOtpBtn');
const verifyOtpBtn = document.getElementById('verifyOtpBtn');
const resendOtpBtn = document.getElementById('resendOtp');

// OTP Box Handling
otpBoxes.forEach((box, index) => {
    box.addEventListener('input', (e) => {
        const value = e.target.value;
        
        // Only allow numbers
        if (!/^\d*$/.test(value)) {
            e.target.value = '';
            return;
        }

        // Add filled class
        if (value) {
            e.target.classList.add('filled');
            // Move to next box
            if (index < otpBoxes.length - 1) {
                otpBoxes[index + 1].focus();
            }
        } else {
            e.target.classList.remove('filled');
        }

        // Auto-submit when all boxes are filled
        const allFilled = Array.from(otpBoxes).every(b => b.value.length === 1);
        if (allFilled) {
            setTimeout(() => {
                verifyOtpForm.dispatchEvent(new Event('submit'));
            }, 300);
        }
    });

    box.addEventListener('keydown', (e) => {
        // Handle backspace
        if (e.key === 'Backspace' && !e.target.value && index > 0) {
            otpBoxes[index - 1].focus();
            otpBoxes[index - 1].value = '';
            otpBoxes[index - 1].classList.remove('filled');
        }

        // Handle arrow keys
        if (e.key === 'ArrowLeft' && index > 0) {
            otpBoxes[index - 1].focus();
        }
        if (e.key === 'ArrowRight' && index < otpBoxes.length - 1) {
            otpBoxes[index + 1].focus();
        }
    });

    // Handle paste
    box.addEventListener('paste', (e) => {
        e.preventDefault();
        const pastedData = e.clipboardData.getData('text').slice(0, 6);
        
        if (/^\d+$/.test(pastedData)) {
            pastedData.split('').forEach((char, i) => {
                if (i < otpBoxes.length) {
                    otpBoxes[i].value = char;
                    otpBoxes[i].classList.add('filled');
                }
            });
            
            // Focus last filled box or last box
            const lastIndex = Math.min(pastedData.length - 1, otpBoxes.length - 1);
            otpBoxes[lastIndex].focus();

            // Auto-submit if all 6 digits pasted
            if (pastedData.length === 6) {
                setTimeout(() => {
                    verifyOtpForm.dispatchEvent(new Event('submit'));
                }, 300);
            }
        }
    });
});

// Request OTP Form Handler
requestOtpForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const phoneNumber = phoneNumberInput.value.trim();
    const storeId = storeIdInput.value.trim();

    // Validation
    if (!/^\d{10}$/.test(phoneNumber)) {
        showStatus('error', 'Please enter a valid 10-digit mobile number');
        return;
    }

    if (!storeId) {
        showStatus('error', 'Please enter Store ID');
        return;
    }

    currentPhoneNumber = phoneNumber;
    currentStoreId = storeId;

    // Show loading state
    setButtonLoading(requestOtpBtn, true);
    showStatus('info', 'Sending OTP to your mobile number...');

    try {
        const response = await fetch('/api/request-otp', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                phoneNumber: phoneNumber,
                storeId: storeId
            })
        });

        const data = await response.json();

        if (data.success) {
            showStatus('success', 'OTP sent successfully! Check your mobile.');
            
            // Show OTP section
            setTimeout(() => {
                phoneSection.classList.remove('active');
                otpSection.classList.add('active');
                otpBoxes[0].focus();
                startResendTimer();
            }, 1000);
        } else {
            showStatus('error', data.message || 'Failed to send OTP');
        }
    } catch (error) {
        console.error('Error:', error);
        showStatus('error', 'Network error. Please check your connection.');
    } finally {
        setButtonLoading(requestOtpBtn, false);
    }
});

// Verify OTP Form Handler
verifyOtpForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const otp = Array.from(otpBoxes).map(box => box.value).join('');

    if (otp.length !== 6) {
        showStatus('error', 'Please enter complete 6-digit OTP');
        return;
    }

    // Show loading state
    setButtonLoading(verifyOtpBtn, true);
    showStatus('info', 'Verifying OTP...');

    try {
        const response = await fetch('/api/verify-otp', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                phoneNumber: currentPhoneNumber,
                otp: otp,
                storeId: currentStoreId
            })
        });

        const data = await response.json();

        if (data.success) {
            showStatus('success', 'OTP verified! Opening locker...');
            
            // Clear resend timer
            if (resendTimer) {
                clearInterval(resendTimer);
            }

            // Show locker UI
            setTimeout(() => {
                showLockerUI(data.lockerId);
            }, 1000);
        } else {
            showStatus('error', data.message || 'Invalid OTP. Please try again.');
            
            // Clear OTP boxes on error
            otpBoxes.forEach(box => {
                box.value = '';
                box.classList.remove('filled');
            });
            otpBoxes[0].focus();
        }
    } catch (error) {
        console.error('Error:', error);
        showStatus('error', 'Network error. Please try again.');
    } finally {
        setButtonLoading(verifyOtpBtn, false);
    }
});

// Resend OTP Handler
resendOtpBtn.addEventListener('click', async () => {
    if (resendOtpBtn.disabled) return;

    setButtonLoading(resendOtpBtn, true);
    showStatus('info', 'Resending OTP...');

    try {
        const response = await fetch('/api/request-otp', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                phoneNumber: currentPhoneNumber,
                storeId: currentStoreId
            })
        });

        const data = await response.json();

        if (data.success) {
            showStatus('success', 'OTP resent successfully!');
            
            // Clear and restart timer
            startResendTimer();
            
            // Clear OTP boxes
            otpBoxes.forEach(box => {
                box.value = '';
                box.classList.remove('filled');
            });
            otpBoxes[0].focus();
        } else {
            showStatus('error', data.message || 'Failed to resend OTP');
        }
    } catch (error) {
        console.error('Error:', error);
        showStatus('error', 'Network error. Please try again.');
    } finally {
        setButtonLoading(resendOtpBtn, false);
    }
});

// Show Locker UI with animation
function showLockerUI(lockerId) {
    otpSection.classList.remove('active');
    lockerSection.classList.add('active');
    
    const lockerDoor = document.getElementById('lockerDoor');
    const lockerStatusText = document.getElementById('lockerStatusText');
    const lockerMessage = document.getElementById('lockerMessage');
    const lockerLock = document.getElementById('lockerLock');
    const timerDisplay = document.getElementById('timerDisplay');
    const lockerInfo = document.getElementById('lockerInfo');
    const closeLockerBtn = document.getElementById('closeLockerBtn');
    const secondsLeft = document.getElementById('secondsLeft');
    const timerProgress = document.getElementById('timerProgress');
    const lockerIdDisplay = document.getElementById('lockerIdDisplay');
    const phoneDisplay = document.getElementById('phoneDisplay');
    const statusIconLarge = document.querySelector('.status-icon-large');

    // Update locker info
    lockerIdDisplay.textContent = lockerId || 'LOCKER-42';
    phoneDisplay.textContent = `+91 ${currentPhoneNumber}`;

    // Animate locker opening
    setTimeout(() => {
        lockerDoor.classList.add('open');
        lockerLock.style.opacity = '0';
        
        setTimeout(() => {
            statusIconLarge.textContent = '🔓';
            statusIconLarge.classList.add('unlocked');
            lockerStatusText.textContent = 'Locker Opened!';
            lockerMessage.textContent = 'You can now access your items';
            
            // Show timer and info
            timerDisplay.style.display = 'block';
            lockerInfo.style.display = 'block';
            
            // Start countdown timer
            startLockerTimer(secondsLeft, timerProgress, lockerDoor, lockerStatusText, lockerMessage, closeLockerBtn, statusIconLarge);
        }, 1000);
    }, 500);
}

// Start locker countdown timer
function startLockerTimer(secondsElement, progressElement, door, statusText, message, closeBtn, iconElement) {
    let timeLeft = lockerOpenTime;
    const circumference = 2 * Math.PI * 54; // radius is 54
    
    secondsElement.textContent = timeLeft;
    
    lockerTimer = setInterval(() => {
        timeLeft--;
        secondsElement.textContent = timeLeft;
        
        // Update progress ring
        const offset = circumference - (timeLeft / lockerOpenTime) * circumference;
        progressElement.style.strokeDashoffset = offset;
        
        if (timeLeft <= 0) {
            clearInterval(lockerTimer);
            
            // Close locker
            door.classList.remove('open');
            iconElement.textContent = '🔒';
            iconElement.classList.remove('unlocked');
            statusText.textContent = 'Locker Closed';
            message.textContent = 'Thank you for using our service!';
            
            // Show close button
            setTimeout(() => {
                closeBtn.style.display = 'block';
            }, 1000);
        }
    }, 1000);
}

// Start resend timer
function startResendTimer() {
    resendCountdown = 30;
    resendOtpBtn.disabled = true;
    
    const resendText = document.getElementById('resendText');
    const resendTimerSpan = document.getElementById('resendTimer');
    const countdown = document.getElementById('countdown');
    
    resendText.style.display = 'none';
    resendTimerSpan.style.display = 'inline';
    
    resendTimer = setInterval(() => {
        resendCountdown--;
        countdown.textContent = resendCountdown;
        
        if (resendCountdown <= 0) {
            clearInterval(resendTimer);
            resendOtpBtn.disabled = false;
            resendText.style.display = 'inline';
            resendTimerSpan.style.display = 'none';
        }
    }, 1000);
}

// Show status message
function showStatus(type, message) {
    statusMessage.className = `status-message ${type}`;
    statusText.textContent = message;
    
    // Update icon based on type
    const iconMap = {
        info: '<path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd"/>',
        success: '<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"/>',
        error: '<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd"/>',
        warning: '<path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd"/>'
    };
    
    const statusIcon = statusMessage.querySelector('.status-icon');
    statusIcon.innerHTML = iconMap[type] || iconMap.info;
}

// Set button loading state
function setButtonLoading(button, isLoading) {
    const btnText = button.querySelector('.btn-text');
    const btnLoader = button.querySelector('.btn-loader');
    
    if (isLoading) {
        button.disabled = true;
        if (btnText) btnText.style.display = 'none';
        if (btnLoader) btnLoader.style.display = 'inline-flex';
    } else {
        button.disabled = false;
        if (btnText) btnText.style.display = 'inline';
        if (btnLoader) btnLoader.style.display = 'none';
    }
}

// Go back to phone number entry
function goBack() {
    if (resendTimer) {
        clearInterval(resendTimer);
    }
    
    otpSection.classList.remove('active');
    phoneSection.classList.add('active');
    
    // Clear OTP boxes
    otpBoxes.forEach(box => {
        box.value = '';
        box.classList.remove('filled');
    });
    
    showStatus('info', 'Enter your phone number to access the locker');
}

// Reset the entire app
function resetApp() {
    if (lockerTimer) {
        clearInterval(lockerTimer);
    }
    if (resendTimer) {
        clearInterval(resendTimer);
    }
    
    // Reset all sections
    lockerSection.classList.remove('active');
    otpSection.classList.remove('active');
    phoneSection.classList.add('active');
    
    // Clear forms
    phoneNumberInput.value = '';
    storeIdInput.value = 'STORE001';
    otpBoxes.forEach(box => {
        box.value = '';
        box.classList.remove('filled');
    });
    
    // Reset locker door
    const lockerDoor = document.getElementById('lockerDoor');
    lockerDoor.classList.remove('open');
    
    // Reset variables
    currentPhoneNumber = '';
    currentStoreId = '';
    
    showStatus('info', 'Enter your phone number to access the locker');
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    console.log('Smart Laundry Locker System initialized');
    showStatus('info', 'Enter your phone number to access the locker');
});

// Handle page visibility for timer management
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        // Pause timers when page is hidden
        if (lockerTimer) clearInterval(lockerTimer);
        if (resendTimer) clearInterval(resendTimer);
    }
});
