using System.IO;
using System.Printing;
using System.Text.Json;
using System.Windows;
using Microsoft.Web.WebView2.Core;

namespace Pandemana.PrintPos.Windows;

public partial class MainWindow : Window
{
    private sealed record ClientSettings(string? PrinterName, int PaperWidthMm);

    private const string PosUrl = "https://pandemana.ssaxxon.com";
    private const string PosOrigin = "https://pandemana.ssaxxon.com";
    private const int MaxTicketBytes = 1_048_576;
    private readonly SemaphoreSlim _printGate = new(1, 1);
    private readonly string _settingsPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Pandemana",
        "PrintPos",
        "settings.json");
    private bool _initializing;

    public MainWindow()
    {
        InitializeComponent();
        Loaded += MainWindow_Loaded;
    }

    private async void MainWindow_Loaded(object sender, RoutedEventArgs e)
    {
        try
        {
            await RefreshPrintersAsync();
            await PosWebView.EnsureCoreWebView2Async();
            var core = PosWebView.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.NavigationStarting += CoreWebView2_NavigationStarting;
            core.NewWindowRequested += CoreWebView2_NewWindowRequested;
            core.WebMessageReceived += CoreWebView2_WebMessageReceived;
            await core.AddScriptToExecuteOnDocumentCreatedAsync(BridgeScript);
            core.Navigate(PosUrl);
        }
        catch (Exception error)
        {
            PrinterStatus.Text = $"No se pudo iniciar WebView2: {error.Message}";
            MessageBox.Show(this, error.Message, "Pandemana Print POS", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }

    private Task RefreshPrintersAsync()
    {
        var savedSettings = new ClientSettings(null, 80);
        string[] printers;
        var settingsError = "";
        try
        {
            savedSettings = ReadSettings();
        }
        catch (Exception error) { settingsError = $"No se pudo leer la configuración guardada: {error.Message}"; }

        try
        {
            using var server = new LocalPrintServer();
            printers = server.GetPrintQueues()
                .Select(queue => queue.Name)
                .Where(name => !string.IsNullOrWhiteSpace(name))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(name => name, StringComparer.CurrentCultureIgnoreCase)
                .ToArray();
        }
        catch (Exception error)
        {
            PrinterStatus.Text = $"No se pudieron consultar las impresoras: {error.Message}";
            return Task.CompletedTask;
        }

        _initializing = true;
        try
        {
            PaperWidthSelector.SelectedIndex = savedSettings.PaperWidthMm == 58 ? 0 : 1;
            PrinterSelector.ItemsSource = printers;
            PrinterSelector.SelectedItem = printers.FirstOrDefault(name =>
                string.Equals(name, savedSettings.PrinterName, StringComparison.OrdinalIgnoreCase));
        }
        finally
        {
            _initializing = false;
        }
        UpdatePrinterStatus();
        if (settingsError.Length > 0) PrinterStatus.Text = settingsError;
        return Task.CompletedTask;
    }

    private ClientSettings ReadSettings()
    {
        if (!File.Exists(_settingsPath)) return new ClientSettings(null, 80);
        using var settings = JsonDocument.Parse(File.ReadAllText(_settingsPath));
        var root = settings.RootElement;
        var printerName = root.TryGetProperty("printerName", out var name) && name.ValueKind == JsonValueKind.String
            ? name.GetString()
            : null;
        var paperWidthMm = root.TryGetProperty("paperWidthMm", out var width) && width.TryGetInt32(out var value)
            ? value
            : 80;
        if (paperWidthMm is not (58 or 80))
            throw new InvalidDataException("El ancho de papel guardado no es válido.");
        return new ClientSettings(printerName, paperWidthMm);
    }

    private void SaveSettings(string? printerName, int paperWidthMm)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(_settingsPath)!);
        File.WriteAllText(_settingsPath, JsonSerializer.Serialize(new { printerName, paperWidthMm }));
    }

    private void UpdatePrinterStatus()
    {
        PrinterStatus.Text = PrinterSelector.SelectedItem is string printerName
            ? $"Impresora de Windows: {printerName}"
            : "Selecciona una impresora instalada en Windows";
    }

    private void PrinterSelector_SelectionChanged(object sender, System.Windows.Controls.SelectionChangedEventArgs e)
    {
        if (_initializing || PrinterSelector.SelectedItem is not string printerName) return;
        try
        {
            SaveSettings(printerName, SelectedPaperWidthMm());
            UpdatePrinterStatus();
        }
        catch (Exception error)
        {
            PrinterStatus.Text = $"No se pudo guardar la impresora: {error.Message}";
        }
    }

    private void PaperWidthSelector_SelectionChanged(object sender, System.Windows.Controls.SelectionChangedEventArgs e)
    {
        if (_initializing || PaperWidthSelector.SelectedIndex < 0) return;
        try
        {
            SaveSettings(PrinterSelector.SelectedItem as string, SelectedPaperWidthMm());
        }
        catch (Exception error)
        {
            PrinterStatus.Text = $"No se pudo guardar el ancho de papel: {error.Message}";
        }
    }

    private int SelectedPaperWidthMm() => PaperWidthSelector.SelectedIndex == 0 ? 58 : 80;

    private async void RefreshPrinters_Click(object sender, RoutedEventArgs e) => await RefreshPrintersAsync();

    private void CoreWebView2_NavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (!IsAllowedPosUrl(e.Uri))
        {
            e.Cancel = true;
            PrinterStatus.Text = "Se bloqueó la navegación fuera del POS autorizado.";
        }
    }

    private void CoreWebView2_NewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (IsAllowedPosUrl(e.Uri)) PosWebView.CoreWebView2.Navigate(e.Uri);
    }

    private static bool IsAllowedPosUrl(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri) &&
        string.Equals(uri.GetLeftPart(UriPartial.Authority), PosOrigin, StringComparison.OrdinalIgnoreCase);

    private async void CoreWebView2_WebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!IsAllowedPosUrl(e.Source))
        {
            PrinterStatus.Text = "Se rechazó una solicitud de impresión de un origen no autorizado.";
            return;
        }

        string requestId = "";
        try
        {
            using var message = JsonDocument.Parse(e.WebMessageAsJson);
            var root = message.RootElement;
            requestId = root.GetProperty("id").GetString() ?? "";
            var type = root.GetProperty("type").GetString();
            if (type == "getPrinterStatus")
            {
                Reply(requestId, true, "Estado de impresora disponible.", PrinterSelector.SelectedItem as string, SelectedPaperWidthMm());
                return;
            }
            if (type == "configurePrinter")
            {
                PrinterSelector.Focus();
                PrinterSelector.IsDropDownOpen = true;
                Reply(requestId, true, "Selecciona la impresora y el ancho de papel en la barra superior.");
                return;
            }
            if (type != "printReceipt")
                throw new InvalidDataException("La operación solicitada no es compatible.");

            var payload = root.GetProperty("payload").GetString()
                ?? throw new InvalidDataException("El ticket está vacío.");
            if (System.Text.Encoding.UTF8.GetByteCount(payload) > MaxTicketBytes)
                throw new InvalidDataException("El ticket excede el tamaño permitido.");
            var printerName = PrinterSelector.SelectedItem as string
                ?? throw new InvalidOperationException("Selecciona primero una impresora de Windows.");
            if (!await _printGate.WaitAsync(0))
                throw new InvalidOperationException("Hay otro ticket en proceso de impresión.");

            try
            {
                var columns = SelectedPaperWidthMm() == 58 ? 32 : 42;
                var bytes = ReceiptFormatter.Format(payload, columns);
                await Task.Run(() => PrinterSpooler.SendRaw(printerName, bytes));
            }
            finally
            {
                _printGate.Release();
            }
            Reply(requestId, true, "Ticket enviado a la cola de impresión.", printerName);
        }
        catch (Exception error)
        {
            Reply(requestId, false, error.Message);
        }
    }

    private void Reply(string requestId, bool success, string message, string? printerName = null, int? paperWidthMm = null)
    {
        var response = JsonSerializer.Serialize(new
        {
            id = requestId,
            success,
            message,
            printerName,
            paperWidthMm
        });
        PosWebView.CoreWebView2.PostWebMessageAsJson(response);
    }

    private const string BridgeScript = """
        (() => {
          if (window.top !== window || !window.chrome?.webview) return;
          const pending = new Map();
          const request = (type, payload) => new Promise((resolve, reject) => {
            const id = crypto.randomUUID();
            pending.set(id, { resolve, reject });
            window.chrome.webview.postMessage({ id, type, payload });
          });
          window.chrome.webview.addEventListener("message", event => {
            const response = event.data;
            const task = pending.get(response.id);
            if (!task) return;
            pending.delete(response.id);
            if (response.success) task.resolve(response);
            else task.reject(new Error(response.message || "Falló la impresión."));
          });
          window.WindowsPosPrinter = {
            getPrinterStatus: () => request("getPrinterStatus"),
            configurePrinter: () => request("configurePrinter"),
            printReceipt: payload => request(
              "printReceipt",
              typeof payload === "string" ? payload : JSON.stringify(payload)
            )
          };
        })();
        """;
}
