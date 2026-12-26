// Makes a photo from a phone small enough to send. Drawing it again also
// leaves out hidden data, such as where it was taken.
const LONGEST_SIDE = 1000;
const MAX_LENGTH = 340_000; // characters of the result, about 250 KB

/** A JPEG as a "data:" address. Throws if the browser cannot open the file. */
export async function shrinkPhoto(file: File): Promise<string> {
  const picture = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  let scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  for (let i = 0; i < 5; i++, scale *= 0.75) {
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const pen = canvas.getContext("2d");
    if (!pen) break;
    pen.fillStyle = "#fff"; // behind see-through pictures
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL("image/jpeg", 0.8);
    if (result.startsWith("data:image/jpeg") && result.length < MAX_LENGTH) return result;
  }
  throw new Error("too large");
}

/** Puts a picture on the clipboard, ready to paste into a chat. */
export async function copyPicture(address: string): Promise<void> {
  const png = async () => {
    const picture = await createImageBitmap(await (await fetch(address)).blob());
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext("2d")?.drawImage(picture, 0, 0);
    return new Promise<Blob>((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("no picture"))), "image/png"));
  };
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png() })]);
}
