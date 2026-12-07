package com.uzairbukhari.photon.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.uzairbukhari.photon.BuildConfig
import com.uzairbukhari.photon.Graph

class MoreTile(val label: String, val icon: ImageVector, val onClick: () -> Unit)

private fun noteFor(label: String) = when (label) {
    "Solar" -> "Power through the day, totals, months"
    "Devices" -> "Switch plugs and appliances, rooms, favourites"
    "Rules" -> "Power rules, device rules and what they did"
    "Settings" -> "Inverter, battery, alerts, appearance, account"
    else -> ""
}

/** The place for everything that is not on the bottom bar: large tiles instead of a small dropdown. */
@Composable
fun MoreScreen(tiles: List<MoreTile>, graph: Graph) {
    Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("More", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onBackground)
        tiles.chunked(2).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                row.forEach { tile ->
                    Surface(
                        Modifier.weight(1f).heightIn(min = 132.dp).clickable(onClick = tile.onClick),
                        shape = RoundedCornerShape(20.dp),
                        color = MaterialTheme.colorScheme.surfaceContainer,
                    ) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) {
                                Icon(tile.icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            }
                            Text(tile.label, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
                            Text(noteFor(tile.label), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                if (row.size == 1) Box(Modifier.weight(1f))
            }
        }
        Text(
            "Photon ${BuildConfig.VERSION_NAME} · ${graph.session.serverUrl.orEmpty().removePrefix("https://")}",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
