import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";

const INK = "#0d3f3c";
const TEXT = "#16211f";
const SOFT = "#4c5f5b";
const BAND = "#eef5f2";
const RULE = "#c5d6d1";

const MARGIN = 42;
const ROW = 20;

type Weight = "regular" | "bold";

/* Figures of equal width, so that amounts line up. Joined letters are off: text copied from the file would lose them. */
const FEATURES = { tnum: true, liga: false } as unknown as PDFKit.Mixins.OpenTypeFeatures[];

const FONTS = path.join(process.cwd(), "src", "fonts", "print");
const FONT_FILES = ["regular", "bold", "regular-ext", "bold-ext", "arabic"];

/* The letters each font file holds. Names in Arabic, Urdu or Persian need a font of their own. */
const ARABIC = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/;
const LATIN = /[\u0021-\u00ff\u0131\u0152\u0153\u2010-\u2027\u2030-\u205e\u20ac\u2212]/;

function runsOf(text: string, weight: Weight): { font: string; text: string }[] {
  const runs: { font: string; text: string }[] = [];
  for (const letter of text.replace(/\u00a0/g, " ")) {
    const last = runs.at(-1);
    const font = letter === " " ? (last?.font ?? weight) : ARABIC.test(letter) ? "arabic" : LATIN.test(letter) ? weight : `${weight}-ext`;
    if (last?.font === font) last.text += letter;
    else runs.push({ font, text: letter });
  }
  return runs;
}

export interface TextStyle {
  size?: number;
  weight?: Weight;
  color?: string;
  align?: "left" | "right";
  /** Longer text is cut off with three dots. */
  width?: number;
}

export interface PdfColumn<Row> {
  title: string;
  /** Its share of the page next to the other columns. */
  share: number;
  end?: boolean;
  soft?: boolean;
  text: (row: Row, index: number) => string;
}

/** A printed page in the look of the register: black data, green rules, pale bands. */
export class Sheet {
  private readonly doc: PDFKit.PDFDocument;
  private readonly pieces: Buffer[] = [];
  readonly left = MARGIN;
  readonly right: number;
  y = MARGIN;

  constructor({ title, author, landscape = false }: { title: string; author: string; landscape?: boolean }) {
    this.doc = new PDFDocument({
      size: "A4", layout: landscape ? "landscape" : "portrait", margin: 0, bufferPages: true, info: { Title: title, Author: author },
    });
    for (const name of FONT_FILES) this.doc.registerFont(name, path.join(FONTS, `${name}.woff`));
    this.doc.on("data", (piece: Buffer) => this.pieces.push(piece));
    this.right = this.doc.page.width - MARGIN;
  }

  get bottom(): number {
    return this.doc.page.height - MARGIN - 18;
  }

  private widthOf(runs: { font: string; text: string }[], size: number): number {
    return runs.reduce((sum, run) => sum + this.doc.font(run.font).fontSize(size).widthOfString(run.text, { features: FEATURES }), 0);
  }

  /** Writes one line. `y` is the line the letters stand on, so that different fonts sit level. */
  write(text: string, x: number, y: number, { size = 10, weight = "regular", color = TEXT, align = "left", width }: TextStyle = {}): void {
    let runs = runsOf(text, weight);
    let taken = this.widthOf(runs, size);
    for (let letters = [...text]; width !== undefined && taken > width && letters.length > 1; ) {
      letters = letters.slice(0, -1);
      runs = runsOf(`${letters.join("").trimEnd()}\u2026`, weight);
      taken = this.widthOf(runs, size);
    }
    let at = align === "right" ? x - taken : x;
    for (const run of runs) {
      this.doc.font(run.font).fontSize(size).fillColor(color);
      const runWidth = this.doc.widthOfString(run.text, { features: FEATURES });
      this.doc.text(run.text, at, y, { lineBreak: false, baseline: "alphabetic", features: FEATURES });
      at += runWidth;
    }
  }

  line(y: number, { from = this.left, to = this.right, color = INK, width = 0.8 } = {}): void {
    this.doc.moveTo(from, y).lineTo(to, y).lineWidth(width).strokeColor(color).stroke();
  }

  table<Row>(columns: PdfColumn<Row>[], rows: Row[], total?: string[]): void {
    const all = columns.reduce((sum, column) => sum + column.share, 0);
    const gap = 10;
    let x = this.left;
    const places = columns.map((column) => {
      const width = ((this.right - this.left) * column.share) / all;
      const place = { start: x + gap / 2, end: x + width - gap / 2, width: width - gap };
      x += width;
      return place;
    });
    const cells = (texts: string[], y: number, style: (column: PdfColumn<Row>) => TextStyle) =>
      texts.forEach((text, index) => {
        const { start, end, width } = places[index]!;
        const column = columns[index]!;
        this.write(text, column.end ? end : start, y, { width, align: column.end ? "right" : "left", ...style(column) });
      });
    const headings = () => {
      cells(columns.map((column) => column.title), this.y + 10, () => ({ size: 8.5, color: SOFT, weight: "bold" }));
      this.y += 17;
      this.line(this.y);
    };

    headings();
    rows.forEach((row, index) => {
      if (this.y + ROW > this.bottom) {
        this.newPage();
        headings();
      }
      if (index % 2 === 1) this.doc.rect(this.left, this.y + 0.5, this.right - this.left, ROW).fill(BAND);
      cells(columns.map((column) => column.text(row, index)), this.y + 13.5, (column) => ({ size: 9.5, color: column.soft ? SOFT : TEXT }));
      this.y += ROW;
    });
    this.line(this.y + 0.5);
    if (total) {
      if (this.y + ROW + 6 > this.bottom) this.newPage();
      cells(total, this.y + 16, () => ({ size: 10, weight: "bold", width: undefined }));
      this.y += ROW + 6;
    }
  }

  newPage(): void {
    this.doc.addPage();
    this.y = MARGIN;
  }

  /** Numbers the pages and hands over the finished file. */
  async finish(note: string): Promise<Buffer> {
    const { count } = this.doc.bufferedPageRange();
    for (let page = 0; page < count; page++) {
      this.doc.switchToPage(page);
      const y = this.doc.page.height - MARGIN + 6;
      this.line(y - 14, { color: RULE, width: 0.6 });
      this.write(note, this.left, y, { size: 8.5, color: SOFT });
      this.write(`Page ${page + 1} of ${count}`, this.right, y, { size: 8.5, color: SOFT, align: "right" });
    }
    const done = new Promise<Buffer>((resolve, reject) => {
      this.doc.on("end", () => resolve(Buffer.concat(this.pieces)));
      this.doc.on("error", reject);
    });
    this.doc.end();
    return done;
  }
}

export const PDF_COLORS = { INK, SOFT };
