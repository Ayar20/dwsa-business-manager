import type { ReceiptData } from "@/types/receipt";

/**
 * Generates raw ESC/POS binary commands for 58mm (32 chars) or 80mm (48 chars) thermal receipt printers.
 */
export function generateEscPosReceipt(receipt: ReceiptData, paperWidth: 32 | 48 = 32): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];

  const addBytes = (...bytes: number[]) => {
    chunks.push(new Uint8Array(bytes));
  };

  const addLine = (text: string) => {
    chunks.push(encoder.encode(text + "\n"));
  };

  const hr = "-".repeat(paperWidth);

  // Helper to format two columns: left aligned and right aligned
  const formatColumns = (left: string, right: string) => {
    const spaceCount = Math.max(1, paperWidth - left.length - right.length);
    return left + " ".repeat(spaceCount) + right;
  };

  // 1. Initialize printer
  addBytes(0x1b, 0x40);

  // 2. Center Align Header
  addBytes(0x1b, 0x61, 0x01); // Center
  addBytes(0x1b, 0x45, 0x01); // Bold ON
  addBytes(0x1d, 0x21, 0x01); // Double height
  addLine(receipt.storeName);
  addBytes(0x1d, 0x21, 0x00); // Normal text
  addBytes(0x1b, 0x45, 0x00); // Bold OFF

  if (receipt.storeAddress) {
    addLine(receipt.storeAddress);
  }
  if (receipt.storePhone) {
    addLine("Tel: " + receipt.storePhone);
  }

  // 3. Left Align Order Details
  addBytes(0x1b, 0x61, 0x00); // Left align
  addLine(hr);
  addLine(`Receipt: #${receipt.receiptNumber}`);
  addLine(`Date:    ${receipt.date} ${receipt.time || ""}`);
  if (receipt.customerName) {
    addLine(`Client:  ${receipt.customerName}`);
  }
  if (receipt.paymentMethod) {
    addLine(`Pay:     ${receipt.paymentMethod}`);
  }
  addLine(hr);

  // 4. Line Items Table
  addBytes(0x1b, 0x45, 0x01); // Bold header
  addLine(formatColumns("Item / Qty", "Total"));
  addBytes(0x1b, 0x45, 0x00); // Normal
  addLine(hr);

  for (const item of receipt.items) {
    const itemLeft = `${item.name}`;
    const priceRight = `N${item.total.toLocaleString()}`;

    if (itemLeft.length + priceRight.length > paperWidth) {
      addLine(itemLeft);
      addLine(formatColumns(`  ${item.quantity} x N${item.unitPrice.toLocaleString()}`, priceRight));
    } else {
      addLine(formatColumns(itemLeft, priceRight));
      addLine(`  ${item.quantity} x N${item.unitPrice.toLocaleString()}`);
    }
  }

  addLine(hr);

  // 5. Totals
  if (receipt.discount && receipt.discount > 0) {
    addLine(formatColumns("Subtotal:", `N${receipt.subtotal.toLocaleString()}`));
    addLine(formatColumns("Discount:", `-N${receipt.discount.toLocaleString()}`));
  }

  addBytes(0x1b, 0x45, 0x01); // Bold
  addBytes(0x1d, 0x21, 0x01); // Double height
  addLine(formatColumns("TOTAL:", `N${receipt.total.toLocaleString()}`));
  addBytes(0x1d, 0x21, 0x00); // Normal
  addBytes(0x1b, 0x45, 0x00); // Bold OFF
  addLine(hr);

  // 6. Footer
  addBytes(0x1b, 0x61, 0x01); // Center
  addLine("Thank you for your patronage!");
  addLine("Software: DWSA Business Manager");
  addLine("");

  // Feed and paper cut
  addBytes(0x0a, 0x0a, 0x0a);
  addBytes(0x1d, 0x56, 0x41, 0x00); // Cut paper

  // Merge Uint8Array chunks
  const totalLength = chunks.reduce((acc, chunk) => acc + chunk.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }

  return result;
}

/**
 * Sends receipt ESC/POS payload directly to Android RawBT Print Service app.
 * RawBT is the de facto standard Android driver for Bluetooth/USB receipt printers in micro-retail.
 */
export function printViaRawBT(receipt: ReceiptData, paperWidth: 32 | 48 = 32): boolean {
  if (typeof window === "undefined") return false;

  try {
    const escPosBytes = generateEscPosReceipt(receipt, paperWidth);

    // Convert Uint8Array to base64
    let binary = "";
    for (let i = 0; i < escPosBytes.byteLength; i++) {
      binary += String.fromCharCode(escPosBytes[i]);
    }
    const base64Data = window.btoa(binary);

    // Launch Android RawBT Print Intent via custom URL scheme
    const rawBtUrl = `rawbt:data:base64,${base64Data}`;
    window.location.href = rawBtUrl;
    return true;
  } catch (err) {
    console.error("[RawBT Print] Error generating print intent:", err);
    return false;
  }
}

/** Common 128-bit and 16-bit UUIDs used by ESC/POS Bluetooth receipt printers */
const THERMAL_PRINTER_SERVICES = [
  "0000ff00-0000-1000-8000-00805f9b34fb", // Goojprt, POS-5802, Xprinter, Milestone, Mpt-II (Most common)
  "0000ffe0-0000-1000-8000-00805f9b34fb", // Feasycom, HM-Soft transparent BLE
  "000018f0-0000-1000-8000-00805f9b34fb", // Standard POS print service
  "49535343-fe7d-4ae5-8fa9-9fafd205e455", // ISSC Transparent data transmission
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2", // Rongta / RPP series
  "0000ae00-0000-1000-8000-00805f9b34fb", // Netum / ZKTeco thermal series
  "0000e0ff-0000-1000-8000-00805f9b34fb", // Embedded UART BLE printers
];

interface BleCharacteristic {
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  writeValue?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
}

interface BleService {
  uuid: string;
  getCharacteristics: () => Promise<BleCharacteristic[]>;
  getCharacteristic?: (uuid: string) => Promise<BleCharacteristic>;
}

/**
 * Connects directly to a Bluetooth ESC/POS receipt printer via Web Bluetooth API.
 * Uses universal service scanning to support all standard Chinese and international 58mm/80mm printers.
 */
export async function printViaWebBluetooth(
  receipt: ReceiptData,
  paperWidth: 32 | 48 = 32
): Promise<{ success: boolean; error?: string }> {
  if (typeof navigator === "undefined" || !("bluetooth" in navigator)) {
    return {
      success: false,
      error: "Web Bluetooth is not supported on this browser (Safari/iOS does not support Web Bluetooth). Please use Chrome on Android or Desktop, or use RawBT / Standard Print.",
    };
  }

  try {
    const nav = navigator as unknown as {
      bluetooth: {
        requestDevice: (options: unknown) => Promise<{
          name?: string;
          gatt?: {
            connected?: boolean;
            connect: () => Promise<{
              getPrimaryServices: () => Promise<BleService[]>;
              getPrimaryService: (service: string) => Promise<BleService>;
            }>;
          };
        }>;
      };
    };

    // Request device with all thermal printer service profiles registered in optionalServices
    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: THERMAL_PRINTER_SERVICES,
    });

    if (!device.gatt) {
      throw new Error("No Bluetooth GATT server available on the selected printer.");
    }

    const server = await device.gatt.connect();

    // 1. Probe for writable characteristic
    let writeChar: BleCharacteristic | null = null;

    // Try enumerating primary services first
    try {
      const services = await server.getPrimaryServices();
      for (const service of services) {
        try {
          const chars = await service.getCharacteristics();
          for (const char of chars) {
            if (char.properties?.write || char.properties?.writeWithoutResponse) {
              writeChar = char;
              break;
            }
          }
          if (writeChar) break;
        } catch {
          // Continue scanning next service
        }
      }
    } catch {
      // Direct probing fallback
    }

    // 2. Fallback: probe known service UUIDs one by one
    if (!writeChar) {
      for (const serviceUuid of THERMAL_PRINTER_SERVICES) {
        try {
          const service = await server.getPrimaryService(serviceUuid);
          const chars = await service.getCharacteristics();
          for (const char of chars) {
            if (char.properties?.write || char.properties?.writeWithoutResponse) {
              writeChar = char;
              break;
            }
          }
          if (writeChar) break;
        } catch {
          // Not this service, try next
        }
      }
    }

    if (!writeChar) {
      throw new Error(
        `Connected to "${device.name || "Printer"}", but no writable print service was found. If using an Android device, please tap "RawBT POS" for direct driver printing.`
      );
    }

    const escPosBytes = generateEscPosReceipt(receipt, paperWidth);

    // 3. Write in safe BLE MTU chunks (20 bytes) with a tiny delay to prevent printer buffer drops
    const CHUNK_SIZE = 20;
    for (let i = 0; i < escPosBytes.length; i += CHUNK_SIZE) {
      const slice = escPosBytes.slice(i, i + CHUNK_SIZE);
      if (typeof writeChar.writeValueWithoutResponse === "function") {
        await writeChar.writeValueWithoutResponse(slice);
      } else if (typeof writeChar.writeValue === "function") {
        await writeChar.writeValue(slice);
      }
      // 15ms throttle to prevent cheaper printer chips from dropping characters
      if (i + CHUNK_SIZE < escPosBytes.length) {
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
    }

    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Bluetooth pairing failed";
    console.warn("[WebBluetooth Print]:", message);
    return { success: false, error: message };
  }
}
