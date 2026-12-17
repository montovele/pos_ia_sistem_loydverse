package com.pandemana.printpos

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.app.PendingIntent
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.BroadcastReceiver
import android.content.Context
import android.content.pm.PackageManager
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbDeviceConnection
import android.hardware.usb.UsbManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.print.PrintAttributes
import android.print.PrintJob
import android.print.PrintManager
import android.provider.Settings
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.ArrayAdapter
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.OutputStream
import java.net.URI
import java.nio.charset.Charset
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val preferences by lazy { getSharedPreferences("print_pos", Context.MODE_PRIVATE) }
    private val printExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var bluetoothSocket: BluetoothSocket? = null
    private var bluetoothOutput: OutputStream? = null
    private var bluetoothAddress: String? = null
    private val bluetoothAdapter: BluetoothAdapter?
        get() = (getSystemService(BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
    private val usbManager: UsbManager
        get() = getSystemService(Context.USB_SERVICE) as UsbManager
    private val usbPermissionReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action != ACTION_USB_PERMISSION) return
            val granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)
            Toast.makeText(
                this@MainActivity,
                if (granted) "Permiso USB concedido. Repite la acción solicitada."
                else "No se concedió permiso para la impresora USB.",
                Toast.LENGTH_LONG
            ).show()
            if (!granted) {
                dispatchNativeError("No se concedió permiso para la impresora USB.")
            }
        }
    }

    @Volatile
    private var allowedOrigin = ""
    @Volatile
    private var currentPageOrigin = ""
    private lateinit var webView: WebView
    private lateinit var printerStatus: TextView
    private var pendingSettings = false
    private var usbReceiverRegistered = false
    private var activePrintWebView: WebView? = null
    private var activePrintJob: PrintJob? = null
    private var activePrintManager: PrintManager? = null
    private val printJobPoller = object : Runnable {
        override fun run() {
            val manager = activePrintManager ?: return
            val job = activePrintJob ?: return
            val currentJob = manager.printJobs.firstOrNull { it.id == job.id } ?: job
            if (currentJob.isCompleted || currentJob.isFailed || currentJob.isCancelled) {
                finishAndroidPrint(
                    activePrintWebView ?: return,
                    currentJob.isCompleted,
                    when {
                        currentJob.isCompleted -> "El servicio de impresión Android completó el trabajo."
                        currentJob.isCancelled -> "El trabajo de impresión Android fue cancelado."
                        else -> "El servicio de impresión Android informó un fallo."
                    }
                )
            } else {
                mainHandler.postDelayed(this, PRINT_JOB_CHECK_INTERVAL_MS)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val usbFilter = IntentFilter(ACTION_USB_PERMISSION)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(usbPermissionReceiver, usbFilter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(usbPermissionReceiver, usbFilter)
        }
        usbReceiverRegistered = true
        val savedUrl = preferences.getString(KEY_POS_URL, DEFAULT_POS_URL) ?: DEFAULT_POS_URL
        allowedOrigin = originOf(savedUrl) ?: originOf(DEFAULT_POS_URL).orEmpty()
        createContent()
        webView.loadUrl(savedUrl)
    }

    private fun createContent() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(8), dp(12), dp(8))
            setBackgroundColor(Color.rgb(28, 38, 48))
        }
        val title = TextView(this).apply {
            text = "PANDEMANA POS"
            setTextColor(Color.WHITE)
            textSize = 16f
        }
        printerStatus = TextView(this).apply {
            text = printerStatusLabel()
            setTextColor(Color.rgb(215, 225, 235))
            textSize = 12f
            setPadding(dp(12), 0, dp(8), 0)
        }
        val settingsButton = Button(this).apply {
            text = "Configurar"
            setOnClickListener { requestPrinterPermission() }
        }
        header.addView(title, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        header.addView(printerStatus)
        header.addView(settingsButton)

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            addJavascriptInterface(PosPrinterBridge(), "AndroidPosPrinter")
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                    currentPageOrigin = originOf(url).orEmpty()
                }

                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: android.webkit.WebResourceError
                ) {
                    if (request.isForMainFrame) {
                        dispatchNativeError(
                            "No se pudo cargar el POS (error ${error.errorCode}): ${error.description}"
                        )
                    }
                }

                override fun onReceivedHttpError(
                    view: WebView,
                    request: WebResourceRequest,
                    errorResponse: android.webkit.WebResourceResponse
                ) {
                    if (request.isForMainFrame && errorResponse.statusCode >= 500) {
                        dispatchNativeError(
                            "El servidor devolvió HTTP ${errorResponse.statusCode} al cargar el POS."
                        )
                    }
                }

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    return !isAllowedUrl(request.url.toString())
                }
            }
        }
        root.addView(header)
        root.addView(webView, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            0,
            1f
        ))
        setContentView(root)
    }

    private fun showSettingsDialog() {
        val padding = dp(20)
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(padding, dp(8), padding, 0)
        }
        content.addView(label("Dirección del POS"))
        val urlInput = EditText(this).apply {
            setSingleLine(true)
            textSize = 14f
            setText(preferences.getString(KEY_POS_URL, DEFAULT_POS_URL))
            hint = "https://pandemana.ssaxxon.com"
        }
        content.addView(urlInput)

        val choices = printerChoices()
        content.addView(label(
            "Elige una conexión directa o un servicio de impresión de Android. RawBT y otras apps deben estar instaladas y habilitadas en Ajustes de impresión."
        ))
        val printerSpinner = Spinner(this).apply {
            val entries = listOf("Selecciona una impresora") + choices.map { it.label }
            adapter = ArrayAdapter(
                this@MainActivity,
                android.R.layout.simple_spinner_item,
                entries
            ).also {
                it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
            }
            isEnabled = choices.isNotEmpty()
            val savedIndex = selectedPrinterChoiceIndex(choices)
            setSelection(if (savedIndex >= 0) savedIndex + 1 else 0)
        }
        content.addView(printerSpinner)

        val printServicesButton = Button(this).apply {
            text = "Configurar servicios de impresión Android"
            setOnClickListener {
                startActivity(Intent(Settings.ACTION_PRINT_SETTINGS))
            }
        }
        content.addView(printServicesButton)

        content.addView(label("Ancho del papel"))
        val paperWidthSpinner = Spinner(this).apply {
            adapter = ArrayAdapter(
                this@MainActivity,
                android.R.layout.simple_spinner_item,
                listOf("58 mm · 32 columnas", "80 mm · 42 columnas")
            ).also {
                it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
            }
            setSelection(if (preferences.getInt(KEY_PAPER_COLUMNS, 32) == 42) 1 else 0)
        }
        content.addView(paperWidthSpinner)

        val dialog = AlertDialog.Builder(this)
            .setTitle("Impresión de tickets")
            .setView(content)
            .setPositiveButton("Guardar", null)
            .setNegativeButton("Cancelar", null)
            .create()
        val testPrintButton = Button(this).apply {
            text = "Imprimir ticket de prueba"
            setOnClickListener {
                val choice = choices.getOrNull(printerSpinner.selectedItemPosition - 1)
                if (choice == null) {
                    Toast.makeText(this@MainActivity, "Selecciona una impresora o servicio de impresión.", Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }
                if (choice.transport == TRANSPORT_USB) {
                    val device = choice.usbDevice
                    if (device != null && !usbManager.hasPermission(device)) {
                        requestUsbPermission(device)
                        return@setOnClickListener
                    }
                }
                val columns = if (paperWidthSpinner.selectedItemPosition == 1) 42 else 32
                savePrinterChoice(choice)
                preferences.edit().putInt(KEY_PAPER_COLUMNS, columns).apply()
                printerStatus.text = printerStatusLabel()
                dialog.dismiss()
                queuePrint(choice, columns, testReceipt())
            }
        }
        content.addView(testPrintButton)
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val url = urlInput.text.toString().trim()
                if (!isValidPosUrl(url)) {
                    urlInput.error = "Usa HTTPS o una dirección HTTP de la red local."
                    return@setOnClickListener
                }
                val choice = choices.getOrNull(printerSpinner.selectedItemPosition - 1)
                if (choices.isNotEmpty() && choice == null) {
                    Toast.makeText(this@MainActivity, "Selecciona la impresora que usarás por defecto.", Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }
                val columns = if (paperWidthSpinner.selectedItemPosition == 1) 42 else 32
                preferences.edit()
                    .putString(KEY_POS_URL, url)
                    .putInt(KEY_PAPER_COLUMNS, columns)
                    .apply()
                choice?.let(::savePrinterChoice)
                allowedOrigin = originOf(url).orEmpty()
                printerStatus.text = printerStatusLabel()
                if (choice?.transport == TRANSPORT_USB) {
                    val device = choice.usbDevice
                    if (device != null && !usbManager.hasPermission(device)) requestUsbPermission(device)
                }
                webView.loadUrl(url)
                dialog.dismiss()
            }
        }
        dialog.show()
    }

    private fun label(value: String) = TextView(this).apply {
        text = value
        textSize = 13f
        setTextColor(Color.rgb(55, 65, 75))
        setPadding(0, dp(14), 0, dp(2))
    }

    private data class PrinterChoice(
        val label: String,
        val transport: String,
        val bluetoothAddress: String? = null,
        val usbDevice: UsbDevice? = null
    )

    private fun printerChoices(): List<PrinterChoice> {
        val androidPrintService = PrinterChoice(
            label = "Servicio de impresión Android (RawBT y otros)",
            transport = TRANSPORT_ANDROID_PRINT
        )
        val bluetooth = bondedDevices().map {
            PrinterChoice(
                label = "Bluetooth: ${it.name ?: "Impresora"} (${it.address})",
                transport = TRANSPORT_BLUETOOTH,
                bluetoothAddress = it.address
            )
        }
        val usb = usbManager.deviceList.values
            .filter(::hasBulkOutEndpoint)
            .sortedBy { it.deviceName }
            .map {
                PrinterChoice(
                    label = "USB: ${it.productName ?: "Impresora"} (${it.vendorId}:${it.productId})",
                    transport = TRANSPORT_USB,
                    usbDevice = it
                )
            }
        return listOf(androidPrintService) + bluetooth + usb
    }

    private fun selectedPrinterChoiceIndex(choices: List<PrinterChoice>): Int {
        val transport = preferences.getString(KEY_PRINTER_TRANSPORT, TRANSPORT_BLUETOOTH)
        if (transport == TRANSPORT_ANDROID_PRINT) {
            return choices.indexOfFirst { it.transport == TRANSPORT_ANDROID_PRINT }
        }
        val savedUsbName = preferences.getString(KEY_USB_DEVICE_NAME, null)
        return choices.indexOfFirst { choice ->
            if (transport == TRANSPORT_USB && choice.transport == TRANSPORT_USB) {
                val device = choice.usbDevice ?: return@indexOfFirst false
                if (savedUsbName != null) {
                    device.deviceName == savedUsbName
                } else {
                    val matchingDevices = choices.filter { candidate ->
                        val candidateDevice = candidate.usbDevice
                        candidate.transport == TRANSPORT_USB &&
                            candidateDevice != null &&
                            candidateDevice.vendorId == preferences.getInt(KEY_USB_VENDOR_ID, -1) &&
                            candidateDevice.productId == preferences.getInt(KEY_USB_PRODUCT_ID, -1)
                    }
                    matchingDevices.size == 1 && matchingDevices.first() == choice
                }
            } else {
                choice.transport == TRANSPORT_BLUETOOTH &&
                    choice.bluetoothAddress == preferences.getString(KEY_PRINTER_ADDRESS, null)
            }
        }
    }

    private fun hasBulkOutEndpoint(device: UsbDevice): Boolean =
        (0 until device.interfaceCount).any { interfaceIndex ->
            val usbInterface = device.getInterface(interfaceIndex)
            (0 until usbInterface.endpointCount).any { endpointIndex ->
                val endpoint = usbInterface.getEndpoint(endpointIndex)
                endpoint.direction == UsbConstants.USB_DIR_OUT &&
                    endpoint.type == UsbConstants.USB_ENDPOINT_XFER_BULK
            }
        }

    private fun requestUsbPermission(device: UsbDevice) {
        val permissionIntent = PendingIntent.getBroadcast(
            this,
            device.deviceId,
            Intent(ACTION_USB_PERMISSION).setPackage(packageName),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        usbManager.requestPermission(device, permissionIntent)
    }

    private fun bondedDevices(): List<BluetoothDevice> {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
        ) return emptyList()
        return try {
            bluetoothAdapter?.bondedDevices?.sortedBy { it.name ?: it.address } ?: emptyList()
        } catch (_: SecurityException) {
            emptyList()
        }
    }

    private fun requestPrinterPermission() {
        if (bluetoothAdapter == null) {
            showSettingsDialog()
            return
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
        ) {
            showSettingsDialog()
            return
        }
        pendingSettings = true
        requestPermissions(arrayOf(Manifest.permission.BLUETOOTH_CONNECT), REQUEST_BLUETOOTH_CONNECT)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_BLUETOOTH_CONNECT && pendingSettings) {
            pendingSettings = false
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
                showSettingsDialog()
            } else {
                showSettingsDialog()
                val message = "Bluetooth no está disponible sin permiso; puedes configurar USB."
                dispatchNativeError(message)
                Toast.makeText(this, message, Toast.LENGTH_LONG).show()
            }
        }
    }

    private inner class PosPrinterBridge {
        @JavascriptInterface
        fun getPrinterStatus(): String {
            if (allowedOrigin.isBlank() || currentPageOrigin != allowedOrigin) {
                return JSONObject()
                    .put("configured", false)
                    .put("message", "La página no está autorizada para consultar la impresora.")
                    .toString()
            }
            val choice = savedPrinterChoice()
            return JSONObject()
                .put("configured", choice != null)
                .put("printerName", choice?.label?.substringBeforeLast(" ("))
                .put("transport", when (choice?.transport) {
                    TRANSPORT_BLUETOOTH -> "Bluetooth"
                    TRANSPORT_USB -> "USB"
                    TRANSPORT_ANDROID_PRINT -> "Servicio de impresión Android"
                    else -> JSONObject.NULL
                })
                .put("paperWidthMm", if (preferences.getInt(KEY_PAPER_COLUMNS, 32) == 42) 80 else 58)
                .put("message", when (choice?.transport) {
                    TRANSPORT_ANDROID_PRINT -> "Se abrirá el servicio de impresión Android al imprimir."
                    null -> "Configura una impresora Bluetooth/USB o un servicio de impresión Android."
                    else -> "Impresora lista para impresión directa."
                })
                .toString()
        }

        @JavascriptInterface
        fun configurePrinter(): Boolean {
            if (allowedOrigin.isBlank() || currentPageOrigin != allowedOrigin) {
                dispatchNativeError("No se pudo abrir la configuración: la página del POS no está autorizada.")
                return false
            }
            mainHandler.post {
                if (!isFinishing && !isDestroyed) requestPrinterPermission()
            }
            return true
        }

        @JavascriptInterface
        fun printReceipt(payload: String): Boolean {
            if (allowedOrigin.isBlank() || currentPageOrigin != allowedOrigin) {
                dispatchNativeError("No se pudo imprimir: la página del POS no está autorizada.")
                return false
            }
            if (payload.length > MAX_TICKET_CHARS) {
                dispatchNativeError("No se pudo imprimir: el ticket supera el tamaño permitido.")
                return false
            }
            val choice = savedPrinterChoice()
            if (choice == null) {
                dispatchNativeError("No se pudo imprimir: no hay una impresora configurada.")
                return false
            }
            val columns = preferences.getInt(KEY_PAPER_COLUMNS, 32)
            mainHandler.post {
                if (isFinishing || isDestroyed) return@post
                queuePrint(choice, columns, payload)
            }
            return true
        }
    }

    private fun savedPrinterChoice(): PrinterChoice? {
        return when (preferences.getString(KEY_PRINTER_TRANSPORT, TRANSPORT_BLUETOOTH)) {
            TRANSPORT_ANDROID_PRINT -> PrinterChoice(
                label = "Servicio de impresión Android (RawBT y otros)",
                transport = TRANSPORT_ANDROID_PRINT
            )
            TRANSPORT_USB -> {
                val device = savedUsbDevice() ?: return null
                PrinterChoice(
                    label = "USB: ${device.productName ?: "Impresora"}",
                    transport = TRANSPORT_USB,
                    usbDevice = device
                )
            }
            else -> {
                val address = preferences.getString(KEY_PRINTER_ADDRESS, null) ?: return null
                val device = bondedDevices().firstOrNull { it.address == address } ?: return null
                PrinterChoice(
                    label = "Bluetooth: ${device.name ?: "Impresora"}",
                    transport = TRANSPORT_BLUETOOTH,
                    bluetoothAddress = address
                )
            }
        }
    }

    private fun savePrinterChoice(choice: PrinterChoice) {
        val previousTransport = preferences.getString(KEY_PRINTER_TRANSPORT, TRANSPORT_BLUETOOTH)
        val previousBluetoothAddress = preferences.getString(KEY_PRINTER_ADDRESS, null)
        val editor = preferences.edit().putString(KEY_PRINTER_TRANSPORT, choice.transport)
        if (choice.transport == TRANSPORT_ANDROID_PRINT) {
            editor
                .remove(KEY_PRINTER_ADDRESS)
                .remove(KEY_USB_DEVICE_NAME)
                .remove(KEY_USB_VENDOR_ID)
                .remove(KEY_USB_PRODUCT_ID)
        } else if (choice.transport == TRANSPORT_USB) {
            val device = choice.usbDevice ?: return
            editor
                .putString(KEY_USB_DEVICE_NAME, device.deviceName)
                .putInt(KEY_USB_VENDOR_ID, device.vendorId)
                .putInt(KEY_USB_PRODUCT_ID, device.productId)
                .remove(KEY_PRINTER_ADDRESS)
        } else {
            val address = choice.bluetoothAddress ?: return
            editor
                .putString(KEY_PRINTER_ADDRESS, address)
                .remove(KEY_USB_DEVICE_NAME)
                .remove(KEY_USB_VENDOR_ID)
                .remove(KEY_USB_PRODUCT_ID)
        }
        editor.apply()
        if (previousTransport == TRANSPORT_BLUETOOTH &&
            (choice.transport != TRANSPORT_BLUETOOTH || choice.bluetoothAddress != previousBluetoothAddress)
        ) {
            printExecutor.execute {
                closeBluetoothSession()?.let { error ->
                    reportPrintResult(false, "No se pudo cerrar la conexión Bluetooth anterior: ${error.message ?: error.javaClass.simpleName}")
                }
            }
        }
    }

    private fun savedUsbDevice(): UsbDevice? {
        val savedName = preferences.getString(KEY_USB_DEVICE_NAME, null)
        val vendorId = preferences.getInt(KEY_USB_VENDOR_ID, -1)
        val productId = preferences.getInt(KEY_USB_PRODUCT_ID, -1)
        val matchingDevices = usbManager.deviceList.values.filter {
            hasBulkOutEndpoint(it) && it.vendorId == vendorId && it.productId == productId
        }
        return matchingDevices.firstOrNull { it.deviceName == savedName }
            ?: matchingDevices.singleOrNull()
    }

    private fun queuePrint(choice: PrinterChoice, width: Int, payload: String) {
        if (choice.transport == TRANSPORT_ANDROID_PRINT) {
            printWithAndroidService(payload, width)
            return
        }
        printExecutor.execute {
            try {
                val bytes = makeReceipt(payload, width)
                when (choice.transport) {
                    TRANSPORT_BLUETOOTH -> {
                        val address = choice.bluetoothAddress
                            ?: throw IllegalStateException("No se configuró la dirección Bluetooth.")
                        val device = bondedDevices().firstOrNull { it.address == address }
                            ?: throw IllegalStateException("La impresora ya no está vinculada. Revisa Bluetooth.")
                        sendToPrinter(device, bytes)
                    }
                    TRANSPORT_USB -> {
                        val device = choice.usbDevice
                            ?: throw IllegalStateException("La impresora USB ya no está conectada.")
                        if (!usbManager.hasPermission(device)) {
                            throw IllegalStateException("Android no concedió permiso para la impresora USB.")
                        }
                        sendToUsbPrinter(device, bytes)
                    }
                    else -> throw IllegalStateException("El tipo de conexión no es compatible.")
                }
                reportPrintResult(true, "Ticket enviado directamente a la impresora.")
            } catch (error: Exception) {
                reportPrintResult(false, "No se pudo imprimir: ${error.message ?: "revisa la conexión de la impresora"}")
            }
        }
    }

    private fun sendToPrinter(device: BluetoothDevice, bytes: ByteArray) {
        var phase = "conectar"
        var transmissionStarted = false
        try {
            val output = bluetoothOutputFor(device)
            phase = "transmitir"
            transmissionStarted = true
            output.write(bytes)
            phase = "vaciar el flujo"
            output.flush()
        } catch (error: Exception) {
            val detailedError = IllegalStateException(
                "Bluetooth falló al $phase (${error.javaClass.simpleName}): ${error.message ?: "sin detalle"}" +
                    if (transmissionStarted) " El ticket pudo enviarse parcial o totalmente; verifica antes de reimprimir." else "",
                error
            )
            closeBluetoothSession()?.let(detailedError::addSuppressed)
            throw detailedError
        }
    }

    private fun bluetoothOutputFor(device: BluetoothDevice): OutputStream {
        val currentSocket = bluetoothSocket
        if (bluetoothAddress == device.address && currentSocket?.isConnected == true) {
            return bluetoothOutput
                ?: throw IllegalStateException("La conexión Bluetooth no tiene un flujo de salida disponible.")
        }
        closeBluetoothSession()?.let {
            throw IllegalStateException("No se pudo cerrar la conexión Bluetooth anterior.", it)
        }

        var lastError: Exception? = null
        for (attempt in 1..MAX_BLUETOOTH_CONNECT_ATTEMPTS) {
            var candidate: BluetoothSocket? = null
            try {
                candidate = device.createRfcommSocketToServiceRecord(SPP_UUID)
                candidate.connect()
                val output = candidate.outputStream
                bluetoothSocket = candidate
                bluetoothOutput = output
                bluetoothAddress = device.address
                return output
            } catch (error: Exception) {
                candidate?.let { socket ->
                    try {
                        socket.close()
                    } catch (closeError: Exception) {
                        error.addSuppressed(closeError)
                    }
                }
                lastError = error
                if (attempt < MAX_BLUETOOTH_CONNECT_ATTEMPTS) {
                    try {
                        Thread.sleep(BLUETOOTH_RETRY_DELAY_MS)
                    } catch (interrupted: InterruptedException) {
                        Thread.currentThread().interrupt()
                        throw IllegalStateException("Se interrumpió la conexión Bluetooth.", interrupted)
                    }
                }
            }
        }
        val cause = lastError ?: IllegalStateException("No se pudo crear el socket Bluetooth.")
        throw IllegalStateException(
            "No se pudo conectar a la impresora Bluetooth después de $MAX_BLUETOOTH_CONNECT_ATTEMPTS intentos: " +
                (cause.message ?: cause.javaClass.simpleName),
            cause
        )
    }

    private fun closeBluetoothSession(): Exception? {
        val socket = bluetoothSocket
        bluetoothSocket = null
        bluetoothOutput = null
        bluetoothAddress = null
        return try {
            socket?.close()
            null
        } catch (error: Exception) {
            error
        }
    }

    private fun printWithAndroidService(payload: String, width: Int) {
        if (activePrintWebView != null) {
            reportPrintResult(false, "Ya hay un trabajo del servicio de impresión Android en curso.")
            return
        }
        val html = try {
            makeReceiptHtml(payload, width)
        } catch (error: Exception) {
            reportPrintResult(false, "No se pudo preparar el ticket para Android Print: ${error.message ?: "datos no válidos"}")
            return
        }

        val printWebView = WebView(this)
        activePrintWebView = printWebView
        printWebView.settings.javaScriptEnabled = false
        printWebView.settings.allowFileAccess = false
        printWebView.settings.allowContentAccess = false
        printWebView.alpha = 0f
        (webView.parent as? ViewGroup)?.addView(
            printWebView,
            ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1)
        )
        printWebView.webViewClient = object : WebViewClient() {
            private var submitted = false

            override fun onPageFinished(view: WebView, url: String) {
                if (submitted || view !== activePrintWebView) return
                submitted = true
                try {
                    val manager = getSystemService(Context.PRINT_SERVICE) as PrintManager
                    val adapter = view.createPrintDocumentAdapter("Pandemana POS")
                    val paperWidthMils = if (width == 42) 3150 else 2283
                    val attributes = PrintAttributes.Builder()
                        .setMediaSize(PrintAttributes.MediaSize(
                            if (width == 42) "pandemana_80mm" else "pandemana_58mm",
                            if (width == 42) "80 mm" else "58 mm",
                            paperWidthMils,
                            11000
                        ))
                        .setResolution(PrintAttributes.Resolution("pandemana", "POS", 203, 203))
                        .setColorMode(PrintAttributes.COLOR_MODE_MONOCHROME)
                        .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                        .build()
                    val job = manager.print("Pandemana POS", adapter, attributes)
                    activePrintJob = job
                    activePrintManager = manager
                    mainHandler.postDelayed(printJobPoller, PRINT_JOB_CHECK_INTERVAL_MS)
                    reportPrintResult(true, "Se abrió Android Print; elige RawBT u otro servicio de impresión disponible.")
                } catch (error: Exception) {
                    finishAndroidPrint(view, false, "No se pudo abrir Android Print: ${error.message ?: "error del sistema"}")
                }
            }
        }
        printWebView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }

    private fun finishAndroidPrint(view: WebView, success: Boolean, message: String) {
        if (activePrintWebView !== view) return
        mainHandler.removeCallbacks(printJobPoller)
        activePrintJob = null
        activePrintManager = null
        activePrintWebView = null
        (view.parent as? ViewGroup)?.removeView(view)
        view.stopLoading()
        view.destroy()
        reportPrintResult(success, message)
    }

    private fun makeReceiptHtml(payload: String, width: Int): String {
        val data = JSONObject(payload)
        val sale = data.getJSONObject("sale")
        val receiptWidth = if (width == 42) 80 else 58
        val rows = StringBuilder()
        fun text(value: String) = escapeHtml(value)
        fun row(label: String, value: String, emphasis: Boolean = false) {
            val className = if (emphasis) "row total" else "row"
            rows.append("<div class=\"$className\"><span>${text(label)}</span><span>${text(value)}</span></div>")
        }
        fun amount(value: Double) = "\$" + String.format(Locale.US, "%,.2f", value)

        rows.append("<div class=\"center\"><strong>PANDEMANA POS</strong></div>")
        rows.append("<div class=\"center\">${text(data.optString("storeName", "Sucursal"))}</div>")
        rows.append("<div class=\"center\">${text(data.optString("displayCreatedAt", ""))}</div>")
        rows.append("<div class=\"center\"><strong>${text(sale.optString("receiptNumber", "Ticket"))}</strong></div>")
        rows.append("<hr>")
        val items = sale.optJSONArray("lines") ?: JSONArray()
        for (index in 0 until items.length()) {
            val item = items.optJSONObject(index) ?: continue
            val quantity = item.optDouble("quantity", 0.0)
            val variant = item.optJSONObject("variant")?.optString("name").orEmpty()
            val label = "${quantityLabel(quantity)} x " +
                listOf(item.optString("name", "Artículo"), variant).filter { it.isNotBlank() }.joinToString(" · ")
            row(label, amount(quantity * item.optDouble("unitPrice", 0.0)))
            val modifiers = item.optJSONArray("modifiers")
            if (modifiers != null) {
                val names = (0 until modifiers.length()).mapNotNull { modifiers.optJSONObject(it)?.optString("name") }
                if (names.isNotEmpty()) rows.append("<div class=\"detail\">${text(names.joinToString(", "))}</div>")
            }
            val itemDiscount = item.optDouble("discount", 0.0)
            if (itemDiscount > 0) row("  Descuento", "-" + amount(itemDiscount))
        }
        rows.append("<hr>")
        row("Subtotal", amount(sale.optDouble("subtotal", 0.0)))
        val discount = sale.optDouble("discount", 0.0)
        if (discount > 0) row("Descuento", "-" + amount(discount))
        row("Impuestos", amount(sale.optDouble("tax", 0.0)))
        row("TOTAL", amount(sale.optDouble("total", 0.0)), true)
        val payments = sale.optJSONArray("payments")
        if (payments != null && payments.length() > 0) {
            for (index in 0 until payments.length()) {
                val payment = payments.optJSONObject(index) ?: continue
                row(paymentLabel(payment.optString("method")), amount(payment.optDouble("amount", 0.0)))
                if (payment.optString("method") == "Cash" && !payment.isNull("cashReceived")) {
                    row("Recibido", amount(payment.optDouble("cashReceived", 0.0)))
                    row("Cambio", amount(payment.optDouble("changeGiven", 0.0)))
                }
            }
        } else {
            rows.append("<div>Forma de pago: ${text(paymentLabel(sale.optString("paymentMethod")))}</div>")
        }
        if (sale.optString("customerName").isNotBlank()) {
            rows.append("<div>Cliente: ${text(sale.optString("customerName"))}</div>")
        }
        if (sale.optString("note").isNotBlank()) rows.append("<div>${text(sale.optString("note"))}</div>")
        rows.append("<div class=\"center thanks\">Gracias por tu compra</div>")

        return """
            <!doctype html><html><head><meta charset="utf-8">
            <style>
              @page { margin: 0; }
              body { box-sizing: border-box; width: ${receiptWidth}mm; margin: 0; padding: 3mm; color: #000; font: 10pt monospace; }
              .center { text-align: center; margin: 1mm 0; }
              .row { display: flex; justify-content: space-between; gap: 2mm; margin: 1mm 0; }
              .row span:first-child { overflow-wrap: anywhere; }
              .row span:last-child { white-space: nowrap; }
              .total { font-weight: bold; }
              .detail { margin-left: 2mm; overflow-wrap: anywhere; }
              hr { border: 0; border-top: 1px dashed #000; }
              .thanks { margin-top: 4mm; }
            </style></head><body>$rows</body></html>
        """.trimIndent()
    }

    private fun escapeHtml(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&#39;")

    private fun sendToUsbPrinter(device: UsbDevice, bytes: ByteArray) {
        val connection: UsbDeviceConnection = usbManager.openDevice(device)
            ?: throw IllegalStateException("No se pudo abrir la impresora USB.")
        try {
            for (interfaceIndex in 0 until device.interfaceCount) {
                val usbInterface = device.getInterface(interfaceIndex)
                val endpoint = (0 until usbInterface.endpointCount)
                    .map { usbInterface.getEndpoint(it) }
                    .firstOrNull {
                        it.direction == UsbConstants.USB_DIR_OUT &&
                            it.type == UsbConstants.USB_ENDPOINT_XFER_BULK
                    } ?: continue
                if (!connection.claimInterface(usbInterface, true)) continue
                try {
                    var offset = 0
                    while (offset < bytes.size) {
                        val end = minOf(offset + 2048, bytes.size)
                        val count = connection.bulkTransfer(endpoint, bytes, offset, end - offset, USB_TRANSFER_TIMEOUT_MS)
                        if (count <= 0) {
                            throw IllegalStateException("La impresora USB no aceptó los datos del ticket.")
                        }
                        offset += count
                    }
                    return
                } finally {
                    connection.releaseInterface(usbInterface)
                }
            }
            throw IllegalStateException("La impresora no tiene una salida USB compatible.")
        } finally {
            connection.close()
        }
    }

    private fun makeReceipt(payload: String, width: Int): ByteArray {
        val data = JSONObject(payload)
        val sale = data.getJSONObject("sale")
        val columns = if (width == 42) 42 else 32
        val output = ByteArrayOutputStream()
        val charset = Charset.forName("IBM850")
        fun raw(vararg bytes: Int) = output.write(bytes.map { it.toByte() }.toByteArray())
        fun line(text: String = "") {
            output.write(text.filterNot { Character.isISOControl(it) }.toByteArray(charset))
            output.write(0x0A)
        }
        fun center(text: String) {
            raw(0x1B, 0x61, 0x01)
            line(text)
            raw(0x1B, 0x61, 0x00)
        }
        fun amount(value: Double) = "$" + String.format(Locale.US, "%,.2f", value)
        fun leftAndRight(left: String, right: String): String {
            val leftWidth = (columns - right.length - 1).coerceAtLeast(1)
            return left.take(leftWidth).padEnd(leftWidth) + right.takeLast(columns - leftWidth).padStart(columns - leftWidth)
        }

        raw(0x1B, 0x40)
        raw(0x1B, 0x74, 0x02)
        center("PANDEMANA POS")
        center(data.optString("storeName", "Sucursal"))
        center(data.optString("displayCreatedAt", ""))
        raw(0x1B, 0x45, 0x01)
        center(sale.optString("receiptNumber", "Ticket"))
        raw(0x1B, 0x45, 0x00)
        line("-".repeat(columns))

        val items = sale.optJSONArray("lines") ?: JSONArray()
        for (index in 0 until items.length()) {
            val item = items.optJSONObject(index) ?: continue
            val quantity = item.optDouble("quantity", 0.0)
            val productName = item.optString("name", "Artículo")
            val variant = item.optJSONObject("variant")?.optString("name").orEmpty()
            val label = "${quantityLabel(quantity)} x " + listOf(productName, variant).filter { it.isNotBlank() }.joinToString(" · ")
            val price = amount(quantity * item.optDouble("unitPrice", 0.0))
            val firstWidth = (columns - price.length - 1).coerceAtLeast(1)
            val wrapped = wrapText(label, firstWidth)
            line(leftAndRight(wrapped.firstOrNull().orEmpty(), price))
            wrapped.drop(1).forEach { line(it) }
            val modifiers = item.optJSONArray("modifiers")
            if (modifiers != null) {
                val names = (0 until modifiers.length()).mapNotNull { modifiers.optJSONObject(it)?.optString("name") }
                if (names.isNotEmpty()) wrapText("  ${names.joinToString(", ")}", columns).forEach(::line)
            }
            val itemDiscount = item.optDouble("discount", 0.0)
            if (itemDiscount > 0) line(leftAndRight("  Descuento", "-" + amount(itemDiscount)))
        }
        line("-".repeat(columns))
        line(leftAndRight("Subtotal", amount(sale.optDouble("subtotal", 0.0))))
        val discount = sale.optDouble("discount", 0.0)
        if (discount > 0) line(leftAndRight("Descuento", "-" + amount(discount)))
        line(leftAndRight("Impuestos", amount(sale.optDouble("tax", 0.0))))
        raw(0x1B, 0x45, 0x01)
        line(leftAndRight("TOTAL", amount(sale.optDouble("total", 0.0))))
        raw(0x1B, 0x45, 0x00)

        val payments = sale.optJSONArray("payments")
        if (payments != null && payments.length() > 0) {
            for (index in 0 until payments.length()) {
                val payment = payments.optJSONObject(index) ?: continue
                line(leftAndRight(paymentLabel(payment.optString("method")), amount(payment.optDouble("amount", 0.0))))
                if (payment.optString("method") == "Cash" && !payment.isNull("cashReceived")) {
                    line(leftAndRight("Recibido", amount(payment.optDouble("cashReceived", 0.0))))
                    line(leftAndRight("Cambio", amount(payment.optDouble("changeGiven", 0.0))))
                }
            }
        } else {
            line("Forma de pago: ${paymentLabel(sale.optString("paymentMethod"))}")
        }
        if (sale.optString("customerName").isNotBlank()) wrapText("Cliente: ${sale.optString("customerName")}", columns).forEach(::line)
        if (sale.optString("note").isNotBlank()) wrapText(sale.optString("note"), columns).forEach(::line)
        line()
        center("Gracias por tu compra")
        line()
        line()
        raw(0x1D, 0x56, 0x01)
        return output.toByteArray()
    }

    private fun testReceipt(): String = JSONObject()
        .put("storeName", "Prueba de impresora")
        .put("displayCreatedAt", java.text.SimpleDateFormat("dd/MM/yyyy HH:mm", Locale("es", "MX")).format(java.util.Date()))
        .put("sale", JSONObject()
            .put("receiptNumber", "TEST")
            .put("lines", JSONArray().put(JSONObject()
                .put("quantity", 1)
                .put("name", "Ticket de prueba")
                .put("unitPrice", 1.0)))
            .put("subtotal", 1.0)
            .put("discount", 0.0)
            .put("tax", 0.0)
            .put("total", 1.0)
            .put("paymentMethod", "Cash"))
        .toString()

    private fun quantityLabel(quantity: Double): String =
        if (quantity == quantity.toLong().toDouble()) quantity.toLong().toString() else quantity.toString()

    private fun paymentLabel(method: String): String = when (method) {
        "Cash" -> "Efectivo"
        "Card" -> "Tarjeta"
        "Other" -> "Otro"
        else -> method
    }

    private fun wrapText(value: String, width: Int): List<String> {
        if (value.isBlank()) return listOf("")
        val result = mutableListOf<String>()
        var current = StringBuilder()
        for (word in value.split(Regex("\\s+"))) {
            if (word.length > width) {
                if (current.isNotEmpty()) {
                    result.add(current.toString())
                    current = StringBuilder()
                }
                word.chunked(width).dropLast(1).forEach(result::add)
                current.append(word.takeLast(word.length % width).ifEmpty { word.takeLast(width) })
            } else if (current.isEmpty()) {
                current.append(word)
            } else if (current.length + 1 + word.length <= width) {
                current.append(' ').append(word)
            } else {
                result.add(current.toString())
                current = StringBuilder(word)
            }
        }
        if (current.isNotEmpty()) result.add(current.toString())
        return result
    }

    private fun reportPrintResult(success: Boolean, message: String) {
        mainHandler.post {
            if (isFinishing || isDestroyed) return@post
            printerStatus.text = if (success) "Impresión enviada" else "Error de impresión"
            val event = "window.dispatchEvent(new CustomEvent('android-pos-print-result'," +
                " {detail:{success:$success,message:${JSONObject.quote(message)}}}));"
            if (currentPageOrigin == allowedOrigin) {
                webView.evaluateJavascript(event, null)
            } else {
                Toast.makeText(this, message, if (success) Toast.LENGTH_SHORT else Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun dispatchNativeError(message: String) {
        mainHandler.post {
            if (!::webView.isInitialized || currentPageOrigin != allowedOrigin || isFinishing || isDestroyed) return@post
            val detail = JSONObject().put("message", message)
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('pandemana-native-error',{detail:$detail}));",
                null
            )
        }
    }

    private fun printerStatusLabel(): String =
        savedPrinterChoice()?.label ?: "Sin impresora configurada"

    private fun isValidPosUrl(value: String): Boolean {
        val uri = try {
            URI(value)
        } catch (_: Exception) {
            return false
        }
        val scheme = uri.scheme?.lowercase(Locale.ROOT)
        val host = uri.host ?: return false
        if (scheme == "https") return true
        if (scheme != "http") return false
        return isLocalHost(host)
    }

    private fun isLocalHost(host: String): Boolean {
        val normalized = host.lowercase(Locale.ROOT).removePrefix("[").removeSuffix("]")
        if (normalized == "localhost" || normalized.endsWith(".local") || normalized == "::1") return true
        val octets = normalized.split(".").mapNotNull { it.toIntOrNull() }
        if (octets.size != 4 || octets.any { it !in 0..255 }) return false
        return octets[0] == 10 ||
            (octets[0] == 192 && octets[1] == 168) ||
            (octets[0] == 172 && octets[1] in 16..31) ||
            (octets[0] == 127)
    }

    private fun originOf(value: String): String? {
        val uri = try {
            URI(value)
        } catch (_: Exception) {
            return null
        }
        val scheme = uri.scheme ?: return null
        val host = uri.host ?: return null
        val port = if (uri.port == -1) "" else ":${uri.port}"
        return "${scheme.lowercase(Locale.ROOT)}://${host.lowercase(Locale.ROOT)}$port"
    }

    private fun isAllowedUrl(value: String): Boolean = originOf(value) == allowedOrigin

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    override fun onDestroy() {
        if (usbReceiverRegistered) unregisterReceiver(usbPermissionReceiver)
        mainHandler.removeCallbacks(printJobPoller)
        activePrintWebView?.let { printWebView ->
            (printWebView.parent as? ViewGroup)?.removeView(printWebView)
            printWebView.stopLoading()
            printWebView.destroy()
        }
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface("AndroidPosPrinter")
            webView.destroy()
        }
        printExecutor.execute {
            closeBluetoothSession()?.let { error ->
                android.util.Log.w("PandemanaPrintPOS", "No se pudo cerrar la conexión Bluetooth al cerrar la app.", error)
            }
        }
        printExecutor.shutdown()
        super.onDestroy()
    }

    companion object {
        private const val DEFAULT_POS_URL = "https://pandemana.ssaxxon.com"
        private const val KEY_POS_URL = "pos_url"
        private const val KEY_PRINTER_TRANSPORT = "printer_transport"
        private const val KEY_PRINTER_ADDRESS = "printer_address"
        private const val KEY_USB_VENDOR_ID = "usb_vendor_id"
        private const val KEY_USB_PRODUCT_ID = "usb_product_id"
        private const val KEY_USB_DEVICE_NAME = "usb_device_name"
        private const val TRANSPORT_BLUETOOTH = "bluetooth"
        private const val TRANSPORT_USB = "usb"
        private const val TRANSPORT_ANDROID_PRINT = "android_print"
        private const val KEY_PAPER_COLUMNS = "paper_columns"
        private const val ACTION_USB_PERMISSION = "com.pandemana.printpos.USB_PERMISSION"
        private const val MAX_TICKET_CHARS = 1_048_576
        private const val USB_TRANSFER_TIMEOUT_MS = 5000
        private const val MAX_BLUETOOTH_CONNECT_ATTEMPTS = 2
        private const val BLUETOOTH_RETRY_DELAY_MS = 250L
        private const val PRINT_JOB_CHECK_INTERVAL_MS = 1000L
        private const val REQUEST_BLUETOOTH_CONNECT = 1001
        private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
    }
}
