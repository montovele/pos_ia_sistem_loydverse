using System.Globalization;
using System.Text;
using System.Text.Json;

namespace Pandemana.PrintPos.Windows;

internal static class ReceiptFormatter
{
    private static readonly Encoding PrinterEncoding = CreatePrinterEncoding();
    public static byte[] Format(string payload, int columns)
    {
        if (columns is not (32 or 42)) throw new ArgumentOutOfRangeException(nameof(columns));
        using var document = JsonDocument.Parse(payload);
        var root = document.RootElement;
        var sale = root.GetProperty("sale");
        var output = new List<byte>();

        void Raw(params byte[] bytes) => output.AddRange(bytes);
        void Line(string text = "")
        {
            output.AddRange(PrinterEncoding.GetBytes(new string(text.Where(character => !char.IsControl(character)).ToArray())));
            output.Add(0x0A);
        }
        void Center(string text)
        {
            Raw(0x1B, 0x61, 0x01);
            Line(text);
            Raw(0x1B, 0x61, 0x00);
        }

        Raw(0x1B, 0x40, 0x1B, 0x74, 0x02);
        Center("PANDEMANA POS");
        Center(GetString(root, "storeName", "Sucursal"));
        Center(GetString(root, "displayCreatedAt", ""));
        Raw(0x1B, 0x45, 0x01);
        Center(GetString(sale, "receiptNumber", "Ticket"));
        Raw(0x1B, 0x45, 0x00);
        Line(new string('-', columns));

        if (sale.TryGetProperty("lines", out var items) && items.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in items.EnumerateArray())
            {
                var quantity = GetNumber(item, "quantity");
                var name = GetString(item, "name", "Artículo");
                var variant = item.TryGetProperty("variant", out var variantValue)
                    ? GetString(variantValue, "name", "")
                    : "";
                var label = $"{QuantityLabel(quantity)} x {string.Join(" · ", new[] { name, variant }.Where(value => !string.IsNullOrWhiteSpace(value)))}";
                var price = Amount(quantity * GetNumber(item, "unitPrice"));
                var firstWidth = Math.Max(1, columns - price.Length - 1);
                var wrapped = Wrap(label, firstWidth);
                Line(LeftAndRight(wrapped.FirstOrDefault() ?? "", price, columns));
                foreach (var line in wrapped.Skip(1)) Line(line);

                if (item.TryGetProperty("modifiers", out var modifiers) && modifiers.ValueKind == JsonValueKind.Array)
                {
                    var names = modifiers.EnumerateArray()
                        .Select(modifier => GetString(modifier, "name", ""))
                        .Where(value => value.Length > 0)
                        .ToArray();
                    if (names.Length > 0)
                        foreach (var line in Wrap($"  {string.Join(", ", names)}", columns)) Line(line);
                }

                var itemDiscount = GetNumber(item, "discount");
                if (itemDiscount > 0) Line(LeftAndRight("  Descuento", $"-{Amount(itemDiscount)}", columns));
            }
        }

        Line(new string('-', columns));
        Line(LeftAndRight("Subtotal", Amount(GetNumber(sale, "subtotal")), columns));
        var discount = GetNumber(sale, "discount");
        if (discount > 0) Line(LeftAndRight("Descuento", $"-{Amount(discount)}", columns));
        Line(LeftAndRight("Impuestos", Amount(GetNumber(sale, "tax")), columns));
        Raw(0x1B, 0x45, 0x01);
        Line(LeftAndRight("TOTAL", Amount(GetNumber(sale, "total")), columns));
        Raw(0x1B, 0x45, 0x00);

        if (sale.TryGetProperty("payments", out var payments) &&
            payments.ValueKind == JsonValueKind.Array &&
            payments.GetArrayLength() > 0)
        {
            foreach (var payment in payments.EnumerateArray())
            {
                var method = GetString(payment, "method", "");
                Line(LeftAndRight(PaymentLabel(method), Amount(GetNumber(payment, "amount")), columns));
                if (method == "Cash" && payment.TryGetProperty("cashReceived", out var received) &&
                    received.ValueKind != JsonValueKind.Null)
                {
                    Line(LeftAndRight("Recibido", Amount(GetNumber(payment, "cashReceived")), columns));
                    Line(LeftAndRight("Cambio", Amount(GetNumber(payment, "changeGiven")), columns));
                }
            }
        }
        else
        {
            Line($"Forma de pago: {PaymentLabel(GetString(sale, "paymentMethod", ""))}");
        }

        var customer = GetString(sale, "customerName", "");
        if (customer.Length > 0)
            foreach (var line in Wrap($"Cliente: {customer}", columns)) Line(line);
        var note = GetString(sale, "note", "");
        if (note.Length > 0)
            foreach (var line in Wrap(note, columns)) Line(line);
        Line();
        Center("Gracias por tu compra");
        Line();
        Line();
        Raw(0x1D, 0x56, 0x01);
        return output.ToArray();
    }

    private static Encoding CreatePrinterEncoding()
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        return Encoding.GetEncoding(850);
    }

    private static string GetString(JsonElement parent, string property, string fallback) =>
        parent.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString() ?? fallback
            : fallback;

    private static double GetNumber(JsonElement parent, string property) =>
        parent.TryGetProperty(property, out var value) && value.TryGetDouble(out var number) ? number : 0;

    private static string Amount(double value) => "$" + value.ToString("#,##0.00", CultureInfo.InvariantCulture);

    private static string QuantityLabel(double value) =>
        value == Math.Truncate(value)
            ? value.ToString("0", CultureInfo.InvariantCulture)
            : value.ToString(CultureInfo.InvariantCulture);

    private static string PaymentLabel(string method) => method switch
    {
        "Cash" => "Efectivo",
        "Card" => "Tarjeta",
        "Other" => "Otro",
        _ => method
    };

    private static string LeftAndRight(string left, string right, int columns)
    {
        var leftWidth = Math.Max(1, columns - right.Length - 1);
        var rightWidth = columns - leftWidth;
        return left[..Math.Min(left.Length, leftWidth)].PadRight(leftWidth) +
            right[^Math.Min(right.Length, rightWidth)..].PadLeft(rightWidth);
    }

    private static List<string> Wrap(string value, int width)
    {
        if (string.IsNullOrWhiteSpace(value)) return [""];
        var result = new List<string>();
        var current = new StringBuilder();
        foreach (var word in value.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
        {
            if (word.Length > width)
            {
                if (current.Length > 0)
                {
                    result.Add(current.ToString());
                    current.Clear();
                }
                for (var index = 0; index < word.Length; index += width)
                    result.Add(word.Substring(index, Math.Min(width, word.Length - index)));
            }
            else if (current.Length == 0)
            {
                current.Append(word);
            }
            else if (current.Length + 1 + word.Length <= width)
            {
                current.Append(' ').Append(word);
            }
            else
            {
                result.Add(current.ToString());
                current.Clear().Append(word);
            }
        }
        if (current.Length > 0) result.Add(current.ToString());
        return result;
    }
}
