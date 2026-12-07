const reader = document.querySelector("main");
const status = document.querySelector("#status");
const original = document.querySelector("header a").href;
const linkNames = new Map([
  ["/experiment1/samurai/", "Samurai texture fidelity"],
  ["/experiment1/silent-ash/", "Bunny texture fidelity"],
  ["/experiment5/", "Multiview texture optimization"],
  ["/experiment8/", "Strip optimization"],
]);

async function addPage(pdf, number, TextLayer) {
  const page = await pdf.getPage(number);
  const unit = page.getViewport({ scale: 1 });
  const sheet = document.createElement("section");
  sheet.className = "page";
  sheet.setAttribute("aria-label", "Page " + number + " of " + pdf.numPages);
  sheet.style.aspectRatio = unit.width + " / " + unit.height;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const text = document.createElement("div");
  text.className = "textLayer";
  const links = document.createElement("div");
  links.className = "links";
  sheet.append(canvas, text, links);
  reader.append(sheet);

  // Keep the text selectable as the page scales, including after device rotation.
  function sizeText() {
    text.style.setProperty("--total-scale-factor", sheet.clientWidth / unit.width);
  }
  sizeText();
  new ResizeObserver(sizeText).observe(sheet);

  const renderWidth = Math.min(2400, Math.max(1450, sheet.clientWidth * devicePixelRatio));
  const viewport = page.getViewport({ scale: renderWidth / unit.width });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;

  const layer = new TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: unit });
  await layer.render();
  for (const annotation of await page.getAnnotations({ intent: "display" })) {
    if (annotation.subtype !== "Link" || !annotation.url) continue;
    const url = new URL(annotation.url, original);
    if (!["https:", "http:"].includes(url.protocol)) continue;
    const [x1, y1, x2, y2] = unit.convertToViewportRectangle(annotation.rect);
    const link = document.createElement("a");
    link.href = url.href;
    link.setAttribute("aria-label", linkNames.get(url.pathname) || "View " + url.hostname + " source");
    Object.assign(link.style, {
      left: Math.min(x1, x2) / unit.width * 100 + "%",
      top: Math.min(y1, y2) / unit.height * 100 + "%",
      width: Math.abs(x2 - x1) / unit.width * 100 + "%",
      height: Math.abs(y2 - y1) / unit.height * 100 + "%",
    });
    links.append(link);
  }
}

try {
  const { getDocument, GlobalWorkerOptions, TextLayer } = await import("./pdfjs/pdf.min.mjs");
  GlobalWorkerOptions.workerSrc = new URL("./pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  const pdf = await getDocument({
    url: original,
    wasmUrl: new URL("./pdfjs/", import.meta.url).href,
    isEvalSupported: false,
  }).promise;
  for (let number = 1; number <= pdf.numPages; number++) {
    await addPage(pdf, number, TextLayer);
    if (number === 1) status.hidden = true;
  }
} catch (error) {
  status.textContent = "The presentation couldn’t be displayed. Open the original PDF above.";
  status.hidden = false;
  console.error(error);
}
