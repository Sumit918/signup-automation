# Authorized Partner Signup Automation

Fully automated agency signup for https://authorized-partner.vercel.app/
using JavaScript and Playwright Test. No manual input is needed at any step,
including the OTP email verification.

## What the script does
1. Accepts the terms and continues
2. Fills personal details and password
3. Reads the OTP from a temporary inbox (mail.tm API) and verifies it
4. Fills agency details (including the region dropdown)
5. Fills experience, focus area and services
6. Fills business details, uploads two documents and submits
7. Verifies there are no validation errors and that all signup requests succeeded

## Prerequisites
- Node.js ___ (v18 or newer)
- npm ___
- @playwright/test ___ with Chromium
- macOS ___ (also works on Windows/Linux)
- Internet access (the site and the mail.tm API)

## Setup
```
npm install
npx playwright install chromium
```

## Run
```
npm test
```
To run without a visible browser, set `headless: true` in `playwright.config.js`.

## View the report
```
npx playwright show-report
```

## Test data and accounts
- Email: a new temporary inbox is created on every run through the free
  mail.tm API. No account, key or credentials are needed. The OTP is read
  from that inbox automatically.
- Phone, business registration number and agency email: generated each run
- Password: Test@12345 (can be overridden with TEST_PASSWORD)
- Other fields (names, role, address, region, services): fixed dummy values
  at the top of `tests/signup_automation_script.spec.js`
- Upload file: `tests/fixtures/images.jpeg` is created automatically if missing

## Project files
- `tests/signup_automation_script.spec.js`: the signup test
- `tests/helpers/mailbox.js`: temporary inbox and OTP reader
- `playwright.config.js`: browser, video and report settings
- `demo_video.webm`: recording of a successful run
- `test_report.pdf`: test report
- `screenshots/`: screenshot of each step

## Notes
- Every run creates a new account, so the script can be run repeatedly.
- If the OTP email does not arrive within 90 seconds, the test fails with a clear message.
- Option labels such as "Test Prepration" match the site's own spelling.