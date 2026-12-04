// Drive the actual bundled Chromium headlessly against the test's loopback server.
import { chromium } from 'playwright';
const launch = chromium.launch.bind(chromium);
chromium.launch = options => launch({ ...options, headless: true });
