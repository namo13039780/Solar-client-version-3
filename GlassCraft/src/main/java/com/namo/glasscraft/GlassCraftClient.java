package com.namo.glasscraft;

import net.fabricmc.api.ClientModInitializer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class GlassCraftClient implements ClientModInitializer {
    public static final String MOD_ID = "glasscraft";
    public static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);

    @Override
    public void onInitializeClient() {
        LOGGER.info("GlassCraft client initialized. Liquid Glass UI prototype loaded.");
    }
}
