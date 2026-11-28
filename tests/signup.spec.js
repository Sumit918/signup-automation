import { test, expect } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import { execFileSync } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import { createMailbox, waitForOtp } from './helpers/mailbox.js';

// Unique data on every run so "already exists" errors never happen
const stamp = Date.now();
const data = {
  firstName: 'Test',
  lastName: 'User',
  email: '', // filled in at runtime from a temporary inbox
  phone: process.env.TEST_PHONE || '98' + String(stamp).slice(-8),
  password: process.env.TEST_PASSWORD || 'Test@12345',
  agencyName: 'Test Agency',
  role: 'QA',
  agencyEmail: `agency_${stamp}@example.com`,
  website: 'example.com',
  address: 'Kathmandu',
  region: 'Nepal',
  experience: '1 year',
  students: '341',
  focusArea: 'Undergraduate admission for Canada',
  successMetric: '90',
  regNumber: String(stamp).slice(-8),
  preferredCountry: 'Australia',
};

const uploadFile = path.join(__dirname, 'fixtures', 'images.jpeg');

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Finds a dropdown by its label; falls back to the first dropdown on the page
async function getCombo(page, label) {
  const named = page.getByRole('combobox', { name: label });
  return (await named.count()) > 0 ? named.first() : page.getByRole('combobox').first();
}

// Opens a dropdown (if needed), picks an option by its text, then closes the list
async function pickOption(page, trigger, text) {
  const wanted = new RegExp(`^\\s*${escapeRegExp(text)}\\s*$`, 'i');

  // Returns the first visible matching option, or null if none shows up in time.
  // strict = only real list items (used before opening, to avoid false matches)
  async function visibleOption(timeout, strict) {
    const deadline = Date.now() + timeout;
    do {
      const candidates = [
        page.getByRole('option', { name: wanted }),
        page
          .locator('[cmdk-item], [role="menuitem"], [role="menuitemradio"]')
          .filter({ hasText: wanted }),
      ];
      if (!strict) candidates.push(page.getByText(wanted));

      for (const candidate of candidates) {
        const item = candidate.last(); // the popup sits at the end of the page
        if (await item.isVisible().catch(() => false)) return item;
      }
      await page.waitForTimeout(150);
    } while (Date.now() < deadline);
    return null;
  }

  // 1) Maybe the list is already open
  let option = await visibleOption(500, true);

  // 2) Otherwise open it
  if (!option) {
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    option = await visibleOption(5000, false);
  }

  // 3) Maybe the list is searchable: type the value to filter it
  if (!option) {
    await page.keyboard.type(text, { delay: 60 });
    option = await visibleOption(4000, false);
  }

  // 4) Still nothing: explain what is on screen
  if (!option) {
    const seen = await page.locator('[role="option"], [cmdk-item]').allInnerTexts();
    await page.screenshot({
      path: `screenshots/debug_${text.replace(/\W+/g, '_')}.png`,
      fullPage: true,
    });
    throw new Error(
      `Option "${text}" not found. Options visible on screen: ${JSON.stringify(seen)}`
    );
  }

  await option.click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape'); // closes lists that stay open after selecting
}

// After the test, turn Playwright's .webm recording into demo_video.mp4
test.afterEach(async ({ page }) => {
  const video = page.video();
  if (!video) return;

  await page.close(); // the recording is only finished once the page is closed
  const webm = await video.path();
  const mp4 = path.join(process.cwd(), 'demo_video.mp4');

  try {
    try {
      execFileSync(
        ffmpegPath,
        ['-y', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4],
        { stdio: 'ignore' }
      );
    } catch {
      // Some ffmpeg builds lack the H.264 encoder: retry with defaults
      execFileSync(ffmpegPath, ['-y', '-i', webm, mp4], { stdio: 'ignore' });
    }
    console.log('Video saved:', mp4);
  } catch (err) {
    console.log('Could not create mp4:', err.message);
  }
});

test('Complete agency signup flow', async ({ page }) => {
  // Temporary inbox so the OTP email can be read automatically
  const mailbox = await createMailbox();
  data.email = mailbox.address;
  console.log('Using email:', data.email);

  // Record every API call the site makes (non-GET) so we can verify submission
  const apiCalls = [];
  page.on('response', (res) => {
    const req = res.request();
    if (req.method() !== 'GET' && ['fetch', 'xhr'].includes(req.resourceType())) {
      apiCalls.push({ line: `${req.method()} ${res.status()} ${res.url()}`, status: res.status() });
    }
  });

  await test.step('Terms', async () => {
    await page.goto('/register');
    await page.getByRole('checkbox', { name: 'I agree to the Terms of' }).click();
    await page.screenshot({ path: 'screenshots/01_terms.png' });
    await page.getByRole('button', { name: 'Continue' }).click();
  });

  await test.step('Personal details', async () => {
    await page.getByRole('textbox', { name: 'First Name' }).fill(data.firstName);
    await page.getByRole('textbox', { name: 'Last Name' }).fill(data.lastName);
    await page.getByRole('textbox', { name: 'Email Address' }).fill(data.email);
    await page.getByRole('textbox', { name: 'Phone Number' }).fill(data.phone);
    await page.locator('input[name="password"]').fill(data.password);
    await page.locator('input[name="confirmPassword"]').fill(data.password);
    await page.screenshot({ path: 'screenshots/02_personal.png' });
    await page.getByRole('button', { name: 'Next' }).click();
  });

  await test.step('OTP verification (read from email)', async () => {
    const verifyButton = page.getByRole('button', { name: 'Verify Code' });
    await expect(verifyButton).toBeVisible({ timeout: 20000 });
    const otp = await waitForOtp(mailbox.token);
    console.log('OTP received:', otp);
    await page.getByRole('textbox').fill(otp);
    await page.screenshot({ path: 'screenshots/03_otp.png' });
    await verifyButton.click();
  });

  await test.step('Agency details (region dropdown)', async () => {
    await expect(page.getByRole('textbox', { name: 'Role in Agency' })).toBeVisible({
      timeout: 20000,
    });
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(data.agencyName);
    await page.getByRole('textbox', { name: 'Role in Agency' }).fill(data.role);
    await page.getByRole('textbox', { name: 'Email Address' }).fill(data.agencyEmail);
    await page.getByRole('textbox', { name: 'Website' }).fill(data.website);
    await page.getByRole('textbox', { name: 'Address', exact: true }).fill(data.address);
    await pickOption(page, await getCombo(page, /region|operation/i), data.region);
    await page.screenshot({ path: 'screenshots/04_agency.png' });
    await page.getByRole('button', { name: 'Next' }).click();
  });

  await test.step('Experience and services (experience dropdown)', async () => {
    await expect(
      page.getByRole('spinbutton', { name: 'Number of Students Recruited' })
    ).toBeVisible({ timeout: 20000 });
    await pickOption(page, await getCombo(page, /experience/i), data.experience);
    await page.getByRole('spinbutton', { name: 'Number of Students Recruited' }).fill(data.students);
    await page.getByRole('textbox', { name: 'Focus Area' }).fill(data.focusArea);
    await page.getByRole('spinbutton', { name: 'Success Metrics' }).fill(data.successMetric);
    await page.getByRole('checkbox', { name: 'Career Counseling' }).check();
    await page.getByRole('checkbox', { name: 'Admission Applications' }).check();
    await page.getByRole('checkbox', { name: 'Visa Processing' }).check();
    await page.getByRole('checkbox', { name: 'Test Prepration' }).check();
    await page.screenshot({ path: 'screenshots/05_experience.png' });
    await page.getByRole('button', { name: 'Next' }).click();
  });

  await test.step('Business details and uploads', async () => {
    await expect(
      page.getByRole('textbox', { name: 'Business Registration Number' })
    ).toBeVisible({ timeout: 20000 });

    // Create a small real JPEG for the upload fields if one doesn't exist yet
    if (!fs.existsSync(uploadFile)) {
      fs.mkdirSync(path.dirname(uploadFile), { recursive: true });
      await page.screenshot({ path: uploadFile, type: 'jpeg', quality: 60 });
    }

    await page.getByRole('textbox', { name: 'Business Registration Number' }).fill(data.regNumber);
    await pickOption(page, await getCombo(page, /preferred countries/i), data.preferredCountry);
    await page.getByRole('checkbox', { name: 'Universities' }).check();
    await page.getByRole('button', { name: 'Choose File' }).first().setInputFiles(uploadFile);
    await page.getByRole('button', { name: 'Choose File' }).nth(1).setInputFiles(uploadFile);
    await page.screenshot({ path: 'screenshots/06_business.png' });
    await page.getByRole('button', { name: 'Submit' }).click();
  });

  await test.step('Verify signup completed', async () => {
    await page.waitForTimeout(5000); // give the site time to respond to Submit
    console.log('URL after submit:', page.url());
    console.log(
      'Page text:',
      (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 600)
    );
    console.log('API calls:', apiCalls.map((c) => c.line));

    await page.screenshot({ path: 'screenshots/99_final.png', fullPage: true });

    // 1) No form validation errors on screen
    const errors = (
      await page.locator('[role="alert"], .text-red-500, .text-destructive').allInnerTexts()
    ).filter(Boolean);
    expect(errors, 'Form shows validation errors').toEqual([]);

    // 2) Every request the site made during signup succeeded (no 4xx/5xx)
    const failed = apiCalls.filter((c) => c.status >= 400);
    expect(failed.map((c) => c.line), 'Some signup requests failed').toEqual([]);
  });
});