const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage();
  await page.goto("file:///tmp/gatea/gate-a.html", { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: "/tmp/gatea/gate-a.pdf",
    format: "A5",
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate:
      '<div style="width:100%;text-align:center;font-size:7pt;color:#4C6255;font-family:sans-serif">Gate A · <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    margin: { top: "11mm", bottom: "12mm", left: "10mm", right: "10mm" },
  });
  await browser.close();
})();
