using System.ComponentModel;
using System.Runtime.InteropServices;

namespace Pandemana.PrintPos.Windows;

internal static class PrinterSpooler
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct DocInfo
    {
        [MarshalAs(UnmanagedType.LPWStr)]
        public string DocumentName;

        [MarshalAs(UnmanagedType.LPWStr)]
        public string OutputFile;

        [MarshalAs(UnmanagedType.LPWStr)]
        public string DataType;
    }

    [DllImport("winspool.drv", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool OpenPrinter(string printerName, out IntPtr printer, IntPtr defaults);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool ClosePrinter(IntPtr printer);

    [DllImport("winspool.drv", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern int StartDocPrinter(IntPtr printer, int level, ref DocInfo documentInfo);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool EndDocPrinter(IntPtr printer);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool StartPagePrinter(IntPtr printer);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool EndPagePrinter(IntPtr printer);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool WritePrinter(IntPtr printer, byte[] buffer, int count, out int written);

    public static void SendRaw(string printerName, byte[] bytes)
    {
        if (!OpenPrinter(printerName, out var printer, IntPtr.Zero))
            throw new Win32Exception(Marshal.GetLastWin32Error(), "No se pudo abrir la cola de impresión.");

        var documentStarted = false;
        var pageStarted = false;
        try
        {
            var documentInfo = new DocInfo
            {
                DocumentName = "Pandemana POS ticket",
                OutputFile = string.Empty,
                DataType = "RAW"
            };
            if (StartDocPrinter(printer, 1, ref documentInfo) == 0)
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Windows no pudo crear el trabajo de impresión.");
            documentStarted = true;

            if (!StartPagePrinter(printer))
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Windows no pudo iniciar la página de impresión.");
            pageStarted = true;

            var offset = 0;
            while (offset < bytes.Length)
            {
                var remaining = bytes.Length - offset;
                var chunk = offset == 0 ? bytes : bytes[offset..];
                if (!WritePrinter(printer, chunk, remaining, out var written) || written <= 0)
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "La cola de impresión no aceptó todos los datos del ticket.");
                offset += written;
            }
        }
        finally
        {
            if (pageStarted) EndPagePrinter(printer);
            if (documentStarted) EndDocPrinter(printer);
            ClosePrinter(printer);
        }
    }
}
