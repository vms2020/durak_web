package com.example.durak

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import org.json.JSONArray
import org.json.JSONObject

private val Navy = Color(0xFF102D59)
private val NavyPanel = Color(0xFF173963)
private val Felt = Color(0xFF28558F)
private val Green = Color(0xFF0B946B)
private val TextMuted = Color(0xFFAAC0DE)
private val RedCard = Color(0xFFD32D49)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                primary = Green,
                secondary = Color(0xFF8AB7D8),
                background = Navy,
                surface = NavyPanel,
                onPrimary = Color.White,
                onBackground = Color.White,
                onSurface = Color.White,
            )) {
                DurakApp()
            }
        }
    }
}

@Composable
private fun DurakApp() {
    val context = LocalContext.current
    val preferences = remember { context.getSharedPreferences("durak-session", 0) }

    var serverUrl by remember { mutableStateOf(preferences.getString("serverUrl", "ws://10.0.2.2:8080") ?: "ws://10.0.2.2:8080") }
    var playerName by remember { mutableStateOf(preferences.getString("playerName", "") ?: "") }
    var roomCode by remember { mutableStateOf("") }
    var capacity by remember { mutableStateOf(4) }
    var roomState by remember { mutableStateOf<RoomState?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var selectedCardId by remember { mutableStateOf<String?>(null) }

    val client = remember {
        GameSocketClient { event ->
            when (event.optString("type")) {
                "joined" -> {
                    preferences.edit()
                        .putString("roomCode", event.optString("roomCode"))
                        .putString("playerId", event.optString("playerId"))
                        .putString("token", event.optString("token"))
                        .putString("serverUrl", serverUrl)
                        .putString("playerName", playerName)
                        .apply()
                    roomCode = event.optString("roomCode")
                    errorMessage = null
                }
                "state" -> {
                    val json = event.optJSONObject("state")
                    if (json != null) {
                        roomState = parseRoomState(json)
                        selectedCardId = null
                        errorMessage = null
                    }
                }
                "error" -> errorMessage = event.optString("message", "Неизвестная ошибка")
            }
        }
    }

    DisposableEffect(client) {
        onDispose { client.close() }
    }

    LaunchedEffect(Unit) {
        val code = preferences.getString("roomCode", null)
        val playerId = preferences.getString("playerId", null)
        val token = preferences.getString("token", null)
        if (!code.isNullOrBlank() && !playerId.isNullOrBlank() && !token.isNullOrBlank()) {
            client.connect(
                serverUrl,
                JSONObject()
                    .put("type", "reconnect")
                    .put("code", code)
                    .put("playerId", playerId)
                    .put("token", token),
            )
        }
    }

    Surface(modifier = Modifier.fillMaxSize(), color = Navy) {
        when {
            roomState == null -> EntryScreen(
                playerName = playerName,
                onPlayerNameChange = { playerName = it },
                serverUrl = serverUrl,
                onServerUrlChange = { serverUrl = it },
                roomCode = roomCode,
                onRoomCodeChange = { roomCode = it.uppercase().take(6) },
                capacity = capacity,
                onCapacityChange = { capacity = it },
                errorMessage = errorMessage,
                onCreate = {
                    errorMessage = null
                    preferences.edit().putString("serverUrl", serverUrl).putString("playerName", playerName).apply()
                    client.connect(serverUrl, JSONObject().put("type", "create").put("name", playerName).put("capacity", capacity))
                },
                onJoin = {
                    errorMessage = null
                    preferences.edit().putString("serverUrl", serverUrl).putString("playerName", playerName).apply()
                    client.connect(serverUrl, JSONObject().put("type", "join").put("name", playerName).put("code", roomCode))
                },
                onReconnect = {
                    val code = preferences.getString("roomCode", null)
                    val playerId = preferences.getString("playerId", null)
                    val token = preferences.getString("token", null)
                    if (!code.isNullOrBlank() && !playerId.isNullOrBlank() && !token.isNullOrBlank()) {
                        client.connect(serverUrl, JSONObject().put("type", "reconnect").put("code", code).put("playerId", playerId).put("token", token))
                    }
                },
            )
            roomState?.stage == "lobby" -> LobbyScreen(
                state = roomState!!,
                errorMessage = errorMessage,
                onStart = { client.send(JSONObject().put("type", "start")) },
                onLeave = {
                    client.close()
                    roomState = null
                    selectedCardId = null
                    preferences.edit().remove("roomCode").remove("playerId").remove("token").apply()
                },
            )
            else -> GameScreen(
                state = roomState!!,
                selectedCardId = selectedCardId,
                errorMessage = errorMessage,
                onSelectCard = { selectedCardId = it },
                onAction = { type, cardId, attackId -> client.sendAction(type, cardId, attackId) },
                onLeave = {
                    client.close()
                    roomState = null
                    selectedCardId = null
                    preferences.edit().remove("roomCode").remove("playerId").remove("token").apply()
                },
            )
        }
    }
}

@Composable
private fun EntryScreen(
    playerName: String,
    onPlayerNameChange: (String) -> Unit,
    serverUrl: String,
    onServerUrlChange: (String) -> Unit,
    roomCode: String,
    onRoomCodeChange: (String) -> Unit,
    capacity: Int,
    onCapacityChange: (Int) -> Unit,
    errorMessage: String?,
    onCreate: () -> Unit,
    onJoin: () -> Unit,
    onReconnect: () -> Unit,
) {
    var capacityMenu by remember { mutableStateOf(false) }
    val scroll = rememberScrollState()
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(scroll).imePadding().padding(horizontal = 22.dp, vertical = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        BrandHeader()
        Spacer(Modifier.height(22.dp))
        Card(
            modifier = Modifier.widthIn(max = 480.dp).fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = NavyPanel),
            border = BorderStroke(1.dp, Color.White.copy(alpha = .12f)),
            shape = RoundedCornerShape(22.dp),
        ) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(13.dp)) {
                Text("Ваше имя", color = TextMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                OutlinedTextField(value = playerName, onValueChange = onPlayerNameChange, modifier = Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text("Например, Макс") })
                Text("Адрес сервера", color = TextMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                OutlinedTextField(value = serverUrl, onValueChange = onServerUrlChange, modifier = Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text("ws://192.168.1.10:8080") })
                Text("Создать комнату", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                Box {
                    OutlinedButton(onClick = { capacityMenu = true }, modifier = Modifier.fillMaxWidth()) {
                        Text("$capacity игрока", modifier = Modifier.weight(1f), textAlign = TextAlign.Start)
                        Text("▾")
                    }
                    DropdownMenu(expanded = capacityMenu, onDismissRequest = { capacityMenu = false }) {
                        (2..6).forEach { count ->
                            DropdownMenuItem(text = { Text("$count игрока") }, onClick = { onCapacityChange(count); capacityMenu = false })
                        }
                    }
                }
                Button(onClick = onCreate, modifier = Modifier.fillMaxWidth(), enabled = playerName.isNotBlank() && serverUrl.isNotBlank(), colors = ButtonDefaults.buttonColors(containerColor = Green)) {
                    Text("Создать комнату", fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.height(2.dp))
                Text("Присоединиться к комнате", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                OutlinedTextField(value = roomCode, onValueChange = onRoomCodeChange, modifier = Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text("Код из 6 символов") })
                OutlinedButton(onClick = onJoin, modifier = Modifier.fillMaxWidth(), enabled = playerName.isNotBlank() && roomCode.length == 6 && serverUrl.isNotBlank()) {
                    Text("Войти в комнату")
                }
                if (errorMessage != null) Text(errorMessage, color = Color(0xFFFF9AA7), fontSize = 12.sp)
                Text("Эмулятор Android: ws://10.0.2.2:8080. Для реального телефона укажите IP компьютера в локальной сети.", color = TextMuted, fontSize = 10.sp, lineHeight = 14.sp)
                Text("Вернуться в прошлую комнату", color = Color(0xFFBBD7F4), fontSize = 12.sp, modifier = Modifier.align(Alignment.CenterHorizontally).clickable(onClick = onReconnect).padding(8.dp))
            }
        }
    }
}

@Composable
private fun BrandHeader() {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(13.dp)) {
        Box(modifier = Modifier.size(52.dp).clip(RoundedCornerShape(15.dp)).background(Green), contentAlignment = Alignment.Center) {
            Text("♠", fontSize = 30.sp, color = Color.White)
        }
        Column {
            Text("Подкидной дурак", color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp)
            Text("Онлайн-игра на 2–6 человек", color = TextMuted, fontSize = 12.sp)
        }
    }
}

@Composable
private fun LobbyScreen(
    state: RoomState,
    errorMessage: String?,
    onStart: () -> Unit,
    onLeave: () -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        BrandHeader()
        Spacer(Modifier.height(22.dp))
        Card(modifier = Modifier.widthIn(max = 520.dp).fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = NavyPanel), shape = RoundedCornerShape(22.dp)) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("КОМНАТА", color = TextMuted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(state.code, color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 5.sp, modifier = Modifier.weight(1f))
                    OutlinedButton(onClick = { clipboard.setText(AnnotatedString(state.code)) }) { Text("Копировать") }
                }
                Text("Отправьте код друзьям. Они могут войти с браузера или Android.", color = TextMuted, fontSize = 12.sp)
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Игроки", color = Color.White, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.weight(1f))
                    Text("${state.players.size} / ${state.capacity}", color = TextMuted, fontSize = 12.sp)
                }
                state.players.forEach { PlayerRow(it, state) }
                if (state.you == state.hostId) {
                    Button(onClick = onStart, modifier = Modifier.fillMaxWidth(), enabled = state.players.size >= 2, colors = ButtonDefaults.buttonColors(containerColor = Green)) {
                        Text("Начать игру", fontWeight = FontWeight.Bold)
                    }
                } else {
                    Text("Ожидаем, пока создатель комнаты начнёт игру…", color = TextMuted, fontSize = 12.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
                }
                if (errorMessage != null) Text(errorMessage, color = Color(0xFFFF9AA7), fontSize = 12.sp)
                OutlinedButton(onClick = onLeave, modifier = Modifier.fillMaxWidth()) { Text("Выйти из комнаты") }
            }
        }
    }
}

@Composable
private fun PlayerRow(player: PlayerData, state: RoomState) {
    Row(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = .06f)).padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(modifier = Modifier.size(34.dp).clip(CircleShape).background(if (player.online) Green else Color.Gray), contentAlignment = Alignment.Center) {
            Text(player.name.take(1).uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
        }
        Column(Modifier.weight(1f)) {
            Text(player.name + if (player.id == state.you) " (вы)" else "", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            Text(if (player.online) "В сети" else "Не в сети", color = TextMuted, fontSize = 10.sp)
        }
        if (player.id == state.hostId) Text("★", color = Color(0xFFE3C477), fontSize = 18.sp)
    }
}

@Composable
private fun GameScreen(
    state: RoomState,
    selectedCardId: String?,
    errorMessage: String?,
    onSelectCard: (String) -> Unit,
    onAction: (String, String?, String?) -> Unit,
    onLeave: () -> Unit,
) {
    val game = state.game ?: return
    val me = state.players.find { it.id == state.you }
    val isAttacker = game.attackerId == state.you
    val isDefender = game.defenderId == state.you
    val selectedCard = game.hand.find { it.id == selectedCardId }
    val allowedRanks = game.table.flatMap { listOfNotNull(it.attack.rank, it.defense?.rank) }.toSet()
    val canThrow = selectedCard != null && selectedCard.rank in allowedRanks && game.table.size < game.attackLimit
    val allDefended = game.table.isNotEmpty() && game.table.all { it.defense != null }
    val role = when {
        game.phase == "finished" -> "Партия завершена"
        isDefender -> "Вы защищаетесь"
        isAttacker -> "Ваш ход"
        else -> "Можно подкинуть"
    }

    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("♠", color = Color(0xFFBBD6ED), fontSize = 24.sp)
            Text("  Подкидной дурак", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.weight(1f))
            Text("${state.code}", color = TextMuted, fontSize = 11.sp, letterSpacing = 1.sp)
        }
        Spacer(Modifier.height(10.dp))
        Text("Игроки", color = TextMuted, fontSize = 11.sp)
        Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
            state.players.filter { it.id != state.you }.forEach { player ->
                val roleLabel = when (player.id) {
                    game.defenderId -> "Защита"
                    game.attackerId -> "Атака"
                    else -> ""
                }
                Column(
                    modifier = Modifier.width(94.dp).clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = .06f)).padding(7.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(modifier = Modifier.size(30.dp).clip(CircleShape).background(if (player.online) Green else Color.Gray), contentAlignment = Alignment.Center) {
                        Text(player.name.take(1).uppercase(), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                    }
                    Text(player.name, color = Color.White, maxLines = 1, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                    Text("${player.handCount} карт · $roleLabel", color = TextMuted, fontSize = 9.sp, textAlign = TextAlign.Center)
                    Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                        repeat(minOf(player.handCount, 4)) { CardBack(Modifier.width(20.dp).height(29.dp)) }
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
            InfoPill("В колоде", game.deckCount.toString())
            InfoPill("Козырь", game.trumpSuit, if (game.trumpSuit == "♥" || game.trumpSuit == "♦") RedCard else Color.White)
            InfoPill("Лимит", "${game.table.size} / ${game.attackLimit}")
        }
        Spacer(Modifier.height(10.dp))
        Card(modifier = Modifier.fillMaxWidth().height(240.dp), colors = CardDefaults.cardColors(containerColor = Felt), shape = RoundedCornerShape(20.dp)) {
            Column(modifier = Modifier.fillMaxSize().padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Text(game.message, color = TextMuted, fontSize = 11.sp, textAlign = TextAlign.Center)
                Spacer(Modifier.height(15.dp))
                if (game.table.isEmpty()) {
                    Text("Карты атаки появятся здесь", color = Color(0xFFB4CBE6), fontSize = 12.sp)
                } else {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        items(game.table, key = { it.id }) { pair ->
                            Box(modifier = Modifier.width(102.dp).height(132.dp)) {
                                CardFace(pair.attack, modifier = Modifier.align(Alignment.TopStart).clickable(enabled = isDefender && selectedCard != null && pair.defense == null) {
                                    onAction("defend", selectedCardId, pair.id)
                                })
                                if (pair.defense != null) {
                                    CardFace(pair.defense, modifier = Modifier.align(Alignment.BottomEnd).clickable(enabled = false) {})
                                }
                            }
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(13.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(me?.name ?: "Вы", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.weight(1f))
            Text(role, color = TextMuted, fontSize = 11.sp)
        }
        if (errorMessage != null) {
            Text(errorMessage, color = Color(0xFFFF9AA7), fontSize = 11.sp, modifier = Modifier.padding(top = 6.dp))
        }
        Spacer(Modifier.height(8.dp))
        if (game.phase == "finished") {
            Text(
                text = when {
                    game.draw -> "Ничья"
                    game.durakId == state.you -> "Вы остались с картами — дурак"
                    else -> "Вы победили!"
                },
                modifier = Modifier.fillMaxWidth().padding(8.dp),
                color = Color(0xFFEAD28F), fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, textAlign = TextAlign.Center,
            )
            OutlinedButton(onClick = onLeave, modifier = Modifier.fillMaxWidth()) { Text("Выйти из комнаты") }
        } else {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                if (game.phase == "attack" && isAttacker) {
                    Button(onClick = { onAction("attack", selectedCardId, null) }, enabled = selectedCardId != null, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = Green)) {
                        Text("Атаковать", fontSize = 12.sp)
                    }
                }
                if (game.phase == "defense" && isDefender) {
                    Button(onClick = { onAction("take", null, null) }, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFB84055))) {
                        Text("Беру")
                    }
                }
                if (game.phase == "defense" && !isDefender) {
                    Button(onClick = { onAction("throw", selectedCardId, null) }, enabled = canThrow, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = Green)) {
                        Text("Подкинуть", fontSize = 12.sp)
                    }
                    OutlinedButton(onClick = { onAction("done", null, null) }, enabled = allDefended, modifier = Modifier.weight(1f)) {
                        Text("Бито")
                    }
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Ваши карты", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.weight(1f))
            Text("${game.hand.size}", color = TextMuted, fontSize = 11.sp)
        }
        Spacer(Modifier.height(7.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth().height(112.dp), verticalAlignment = Alignment.CenterVertically) {
            items(game.hand, key = { it.id }) { card ->
                CardFace(card, selected = selectedCardId == card.id, modifier = Modifier.clickable { onSelectCard(card.id) })
            }
        }
        Text("Для отбоя выберите свою карту, затем карту атаки на столе.", color = TextMuted.copy(alpha = .8f), fontSize = 10.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 5.dp, bottom = 12.dp))
    }
}

@Composable
private fun InfoPill(label: String, value: String, valueColor: Color = Color.White) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(label, color = TextMuted, fontSize = 9.sp)
        Text(value, color = valueColor, fontWeight = FontWeight.Bold, fontSize = 15.sp)
    }
}

@Composable
private fun CardFace(card: CardData, modifier: Modifier = Modifier, selected: Boolean = false) {
    val context = LocalContext.current
    val assetName = remember(card.rank, card.suit) { cardAssetName(card.rank, card.suit) }
    val drawableId = remember(assetName) {
        context.resources.getIdentifier("card_$assetName", "drawable", context.packageName)
            .takeIf { it != 0 } ?: R.drawable.card_back
    }

    Box(modifier = modifier.width(64.dp).height(96.dp)) {
        Image(
            painter = painterResource(drawableId),
            contentDescription = "${displayCardRank(card.rank)} ${card.suit}",
            contentScale = ContentScale.FillBounds,
            modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(7.dp)),
        )
        if (selected) {
            Box(
                modifier = Modifier.fillMaxSize()
                    .border(3.dp, Color(0xFF4FE1AF), RoundedCornerShape(7.dp)),
            )
        }
    }
}

@Composable
private fun CardBack(modifier: Modifier = Modifier) {
    Image(
        painter = painterResource(R.drawable.card_back),
        contentDescription = "Закрытая карта",
        contentScale = ContentScale.FillBounds,
        modifier = modifier.clip(RoundedCornerShape(4.dp)),
    )
}

private fun cardAssetName(rank: String, suit: String): String {
    val rankName = when (rank) {
        "J" -> "jack"
        "Q" -> "queen"
        "K" -> "king"
        "A" -> "ace"
        else -> rank
    }
    val suitName = when (suit) {
        "♠" -> "spades"
        "♥" -> "hearts"
        "♦" -> "diamonds"
        "♣" -> "clubs"
        else -> error("Неизвестная масть: $suit")
    }
    return "${rankName}_$suitName"
}

private fun displayCardRank(rank: String): String = when (rank) {
    "J" -> "В"
    "Q" -> "Д"
    "K" -> "К"
    "A" -> "Т"
    else -> rank
}

private data class CardData(val id: String, val rank: String, val suit: String)
private data class PlayerData(val id: String, val name: String, val handCount: Int, val online: Boolean)
private data class TablePairData(val id: String, val attack: CardData, val defense: CardData?)
private data class GameData(
    val phase: String,
    val deckCount: Int,
    val trumpSuit: String,
    val message: String,
    val table: List<TablePairData>,
    val attackerId: String,
    val defenderId: String,
    val attackLimit: Int,
    val durakId: String?,
    val winnerIds: List<String>,
    val draw: Boolean,
    val hand: List<CardData>,
)
private data class RoomState(
    val code: String,
    val stage: String,
    val capacity: Int,
    val hostId: String,
    val you: String,
    val players: List<PlayerData>,
    val game: GameData?,
)

private fun parseCard(json: JSONObject): CardData = CardData(
    id = json.optString("id"),
    rank = json.optString("rank"),
    suit = json.optString("suit"),
)

private fun parseCards(array: JSONArray?): List<CardData> = buildList {
    if (array == null) return@buildList
    for (index in 0 until array.length()) {
        val card = array.optJSONObject(index) ?: continue
        add(parseCard(card))
    }
}

private fun parseRoomState(json: JSONObject): RoomState {
    val players = buildList {
        val array = json.optJSONArray("players") ?: JSONArray()
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            add(PlayerData(
                id = item.optString("id"),
                name = item.optString("name"),
                handCount = item.optInt("handCount"),
                online = item.optBoolean("online"),
            ))
        }
    }

    val gameJson = json.optJSONObject("game")
    val game = if (gameJson == null) null else {
        val table = buildList {
            val array = gameJson.optJSONArray("table") ?: JSONArray()
            for (index in 0 until array.length()) {
                val item = array.optJSONObject(index) ?: continue
                val attack = item.optJSONObject("attack") ?: continue
                val defense = item.optJSONObject("defense")
                add(TablePairData(
                    id = item.optString("id"),
                    attack = parseCard(attack),
                    defense = defense?.let(::parseCard),
                ))
            }
        }
        GameData(
            phase = gameJson.optString("phase"),
            deckCount = gameJson.optInt("deckCount"),
            trumpSuit = gameJson.optString("trumpSuit"),
            message = gameJson.optString("message"),
            table = table,
            attackerId = gameJson.optString("attackerId"),
            defenderId = gameJson.optString("defenderId"),
            attackLimit = gameJson.optInt("attackLimit", 6),
            durakId = gameJson.optString("durakId").takeIf { it.isNotBlank() && it != "null" },
            winnerIds = buildList {
                val winnerArray = gameJson.optJSONArray("winnerIds") ?: JSONArray()
                for (index in 0 until winnerArray.length()) add(winnerArray.optString(index))
            },
            draw = gameJson.optBoolean("draw"),
            hand = parseCards(gameJson.optJSONArray("hand")),
        )
    }

    return RoomState(
        code = json.optString("roomCode"),
        stage = json.optString("stage"),
        capacity = json.optInt("capacity", 2),
        hostId = json.optString("hostId"),
        you = json.optString("you"),
        players = players,
        game = game,
    )
}
