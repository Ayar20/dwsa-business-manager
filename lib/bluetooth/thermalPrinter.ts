/**
 * ESC/POS Thermal Printer Library (pure TypeScript, no external deps)
 * Compatible with 58mm and 80mm Bluetooth/USB thermal printers
 * (GOOJPRT, Xprinter, Rongta, Epson, Star, etc.)
 */

// ESC/POS command bytes
const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;
const CR = 0x0d;

/** ESC/POS command helpers */
function bytes(...vals: number[]): Uint8Array {
  return new Uint8Array(vals);
}

function text(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

/** Concatenate multiple Uint8Arrays into one */
function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export interface ThermalPrinterOptions {
  paperWidth?: 58 | 80; // mm — affects line width in chars
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
}

export interface ReceiptLine {
  left: string;
  right: string;
}

export interface PrintReceiptData {
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  receiptNo: string;
  date: string;
  cashier?: string;
  items: Array<{ name: string; qty: number; price: number; total: number }>;
  subtotal: number;
  discount?: number;
  total: number;
  paymentMethod: string;
  amountPaid?: number;
  change?: number;
  customerName?: string;
  note?: string;
  paperWidth?: 58 | 80;
}

export class ThermalPrinterEncoder {
  private paperWidth: 58 | 80;
  private charsPerLine: number;

  constructor(options: ThermalPrinterOptions = {}) {
    this.paperWidth = options.paperWidth ?? 58;
    // 58mm ~32 chars, 80mm ~48 chars at 12cpi
    this.charsPerLine = this.paperWidth === 80 ? 48 : 32;
  }

  /** Initialize printer */
  init(): Uint8Array {
    return bytes(ESC, 0x40); // ESC @ — reset
  }

  /** Bold on/off */
  bold(on: boolean): Uint8Array {
    return bytes(ESC, 0x45, on ? 1 : 0);
  }

  /** Center / Left align */
  align(dir: "left" | "center" | "right"): Uint8Array {
    const val = dir === "left" ? 0 : dir === "center" ? 1 : 2;
    return bytes(ESC, 0x61, val);
  }

  /** Double height + width text size */
  textSize(w: 1 | 2, h: 1 | 2): Uint8Array {
    const n = ((w - 1) << 4) | (h - 1);
    return bytes(GS, 0x21, n);
  }

  /** Print a line of text */
  line(str: string): Uint8Array {
    return concat(text(str), bytes(LF));
  }

  /** Print a separator line */
  separator(char = "-"): Uint8Array {
    return this.line(char.repeat(this.charsPerLine));
  }

  /** Print two-column row (left-aligned + right-aligned) */
  twoColumn(left: string, right: string): Uint8Array {
    const space = this.charsPerLine - left.length - right.length;
    if (space <= 0) {
      return this.line(`${left} ${right}`);
    }
    return this.line(left + " ".repeat(space) + right);
  }

  /** Print blank lines */
  feed(n = 1): Uint8Array {
    return new Uint8Array(Array(n).fill(LF));
  }

  /** Cut paper (partial cut) */
  cut(): Uint8Array {
    return bytes(GS, 0x56, 0x41, 0x03); // partial cut with feed
  }

  /** Encode a full receipt */
  encodeReceipt(data: PrintReceiptData): Uint8Array {
    const cpl = this.paperWidth === 80 ? 48 : 32;
    const fmt = (n: number) =>
      `₦${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const truncate = (s: string, max: number) =>
      s.length > max ? s.slice(0, max - 1) + "…" : s;

    const parts: Uint8Array[] = [
      this.init(),
      // Header: store name
      this.align("center"),
      this.bold(true),
      this.textSize(2, 2),
      this.line(truncate(data.storeName, 16)),
      this.textSize(1, 1),
      this.bold(false),
    ];

    if (data.storeAddress) {
      parts.push(this.line(truncate(data.storeAddress, cpl)));
    }
    if (data.storePhone) {
      parts.push(this.line(data.storePhone));
    }

    parts.push(
      this.separator("="),
      this.align("left"),
      this.line(`Receipt: ${data.receiptNo}`),
      this.line(`Date   : ${data.date}`),
    );

    if (data.cashier) {
      parts.push(this.line(`Cashier: ${data.cashier}`));
    }
    if (data.customerName) {
      parts.push(this.line(`Customer: ${data.customerName}`));
    }

    parts.push(this.separator());

    // Items
    for (const item of data.items) {
      const nameStr = truncate(item.name, cpl - 10);
      const totalStr = fmt(item.total);
      parts.push(this.line(`${nameStr}`));
      const qtyPrice = `  ${item.qty} x ${fmt(item.price)}`;
      parts.push(this.twoColumn(qtyPrice, totalStr));
    }

    parts.push(this.separator());

    // Totals
    if (data.discount && data.discount > 0) {
      parts.push(
        this.twoColumn("Subtotal:", fmt(data.subtotal)),
        this.twoColumn("Discount:", `-${fmt(data.discount)}`),
      );
    }

    parts.push(
      this.bold(true),
      this.textSize(1, 2),
      this.twoColumn("TOTAL:", fmt(data.total)),
      this.textSize(1, 1),
      this.bold(false),
      this.twoColumn("Payment:", data.paymentMethod),
    );

    if (data.amountPaid !== undefined && data.amountPaid > 0) {
      parts.push(this.twoColumn("Paid:", fmt(data.amountPaid)));
    }
    if (data.change !== undefined && data.change > 0) {
      parts.push(this.twoColumn("Change:", fmt(data.change)));
    }

    parts.push(this.separator("="));

    // Footer
    parts.push(
      this.align("center"),
      this.line("Thank you for your purchase!"),
      this.line("Please come again"),
    );

    if (data.note) {
      parts.push(this.feed(1), this.line(data.note));
    }

    parts.push(
      this.feed(3),
      this.cut(),
    );

    return concat(...parts);
  }
}

/** ----------------------------------------------------------------
 *  Web Bluetooth connection & print logic
 *  Supported service UUIDs for common thermal printers:
 *  - Generic / GOOJPRT / Rongta: 0x18F0 / 0xFF00
 *  - Xprinter series: 0x1800 / 0xABF0
 *  We scan for any writable characteristic and use the first found.
 * ---------------------------------------------------------------- */

const THERMAL_SERVICE_UUIDS = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "000018f0-0000-1000-8000-00805f9b34fb",
  "0000abf0-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2", // Star Micronics
];

const THERMAL_CHAR_UUIDS = [
  "00002af1-0000-1000-8000-00805f9b34fb",
  "0000ff02-0000-1000-8000-00805f9b34fb",
  "00002af0-0000-1000-8000-00805f9b34fb",
  "0000ffe1-0000-1000-8000-00805f9b34fb",
  "0000abf2-0000-1000-8000-00805f9b34fb",
];

// Minimal Web Bluetooth API type definitions for browsers
interface BluetoothDevice extends EventTarget {
  name?: string;
  gatt?: {
    connected: boolean;
    connect(): Promise<BluetoothRemoteGATTServer>;
    disconnect(): void;
  };
}

interface BluetoothRemoteGATTServer {
  getPrimaryServices(): Promise<BluetoothRemoteGATTService[]>;
}

interface BluetoothRemoteGATTService {
  getCharacteristics(): Promise<BluetoothRemoteGATTCharacteristic[]>;
}

interface BluetoothRemoteGATTCharacteristic {
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
}

declare global {
  interface Navigator {
    bluetooth?: {
      requestDevice(options: {
        acceptAllDevices?: boolean;
        optionalServices?: string[];
      }): Promise<BluetoothDevice>;
    };
  }
}

export interface BluetoothPrinterDevice {
  device: BluetoothDevice;
  characteristic: BluetoothRemoteGATTCharacteristic;
}

/** Connect to a Bluetooth thermal printer via browser Web Bluetooth API */
export async function connectBluetoothPrinter(): Promise<BluetoothPrinterDevice> {
  if (!navigator.bluetooth) {
    throw new Error(
      "Web Bluetooth is not available. Please use Chrome or Edge on Android/desktop."
    );
  }

  const device = await navigator.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: THERMAL_SERVICE_UUIDS,
  });

  if (!device.gatt) throw new Error("Device does not support GATT");

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();

  for (const service of services) {
    try {
      const characteristics = await service.getCharacteristics();
      for (const char of characteristics) {
        if (
          char.properties.write ||
          char.properties.writeWithoutResponse
        ) {
          return { device, characteristic: char };
        }
      }
    } catch {
      // Service not accessible, try next
    }
  }

  throw new Error(
    "No writable characteristic found. This printer may not be supported."
  );
}

/** Send ESC/POS bytes to printer in 512-byte chunks (Bluetooth MTU limit) */
export async function sendToPrinter(
  characteristic: BluetoothRemoteGATTCharacteristic,
  data: Uint8Array
): Promise<void> {
  const CHUNK = 512;
  for (let offset = 0; offset < data.length; offset += CHUNK) {
    const chunk = data.slice(offset, offset + CHUNK);
    if (characteristic.properties.writeWithoutResponse && characteristic.writeValueWithoutResponse) {
      await characteristic.writeValueWithoutResponse(chunk);
    } else {
      await characteristic.writeValue(chunk);
    }
    // Small delay between chunks to prevent buffer overflow
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** High-level helper: encode a receipt and send it to a connected printer */
export async function printReceipt(
  characteristic: BluetoothRemoteGATTCharacteristic,
  data: PrintReceiptData
): Promise<void> {
  const encoder = new ThermalPrinterEncoder({
    paperWidth: data.paperWidth ?? 58,
  });
  const encoded = encoder.encodeReceipt(data);
  await sendToPrinter(characteristic, encoded);
}
