package dev.pocketphone;

import dev.pocketphone.net.PhoneServer;
import net.fabricmc.api.ModInitializer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Runs on both sides. On a server (or the singleplayer / LAN host) it relays phone packets between players,
 * which is what makes voice, video and photos work.
 */
public class PocketPhone implements ModInitializer {
    public static final String MOD_ID = "pocketphone";
    public static final Logger LOGGER = LoggerFactory.getLogger("PocketPhone");

    @Override
    public void onInitialize() {
        PhoneServer.init();
    }
}
