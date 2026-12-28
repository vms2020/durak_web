package com.example.durak

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class GameSocketClient(
    private val onEvent: (JSONObject) -> Unit,
) {
    private val httpClient = OkHttpClient.Builder()
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private var webSocket: WebSocket? = null
    private var commandOnOpen: JSONObject? = null

    fun connect(url: String, command: JSONObject) {
        webSocket?.close(1000, "Reconnect")
        commandOnOpen = command
        val request = Request.Builder().url(url.trim()).build()
        webSocket = httpClient.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                commandOnOpen?.let { webSocket.send(it.toString()) }
                commandOnOpen = null
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                runCatching { JSONObject(text) }
                    .onSuccess(onEvent)
                    .onFailure { onEvent(JSONObject().put("type", "error").put("message", "Некорректный ответ сервера")) }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                onEvent(JSONObject().put("type", "error").put("message", "Нет связи с сервером: ${t.message ?: "ошибка сети"}"))
            }
        })
    }

    fun send(message: JSONObject) {
        val active = webSocket
        if (active == null || !active.send(message.toString())) {
            onEvent(JSONObject().put("type", "error").put("message", "Нет соединения с сервером"))
        }
    }

    fun sendAction(type: String, cardId: String? = null, attackId: String? = null) {
        val action = JSONObject().put("type", type)
        if (cardId != null) action.put("cardId", cardId)
        if (attackId != null) action.put("attackId", attackId)
        send(JSONObject().put("type", "action").put("action", action))
    }

    fun close() {
        webSocket?.close(1000, "App closed")
        webSocket = null
    }
}
