/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_COMMUNITY_URL?: string;
}

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent;
  export default component;
}

interface Window {
  AndroidPosPrinter?: {
    printReceipt(payload: string): boolean;
    getPrinterStatus(): string;
    configurePrinter(): boolean;
  };
  WindowsPosPrinter?: {
    getPrinterStatus(): Promise<{ success: boolean; message: string; printerName?: string; paperWidthMm?: number }>;
    configurePrinter(): Promise<{ success: boolean; message: string; printerName?: string }>;
    printReceipt(payload: string): Promise<{ success: boolean; message: string; printerName?: string }>;
  };
}
