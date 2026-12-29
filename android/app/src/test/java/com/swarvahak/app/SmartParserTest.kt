package com.swarvahak.app

import com.swarvahak.app.data.SmartParser
import com.swarvahak.app.data.TaskChannel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SmartParserTest {
    @Test
    fun parsesStarbucksMeetingExample() {
        val draft = SmartParser.parse(
            instruction = "Tell tomorrow morning 10am Rahul to come to meeting at 6pm at Starbucks",
            ownerName = "Ankit Gupta",
            defaultLang = "en-IN"
        )
        assertEquals("Rahul", draft.recipientName)
        assertEquals("en-IN", draft.languageCode)
        assertEquals(TaskChannel.CALL_THEN_WHATSAPP, draft.channel)
        assertTrue(draft.script.contains("Ankit Gupta"))
        assertTrue(draft.script.contains("Starbucks"))
    }

    @Test
    fun detectsHindiWhatsAppInstruction() {
        val draft = SmartParser.parse(
            instruction = "Send WhatsApp to Amit in Hindi reminding him about dinner at 8pm",
            ownerName = "Ankit Gupta",
            defaultLang = "en-IN"
        )
        assertEquals("hi-IN", draft.languageCode)
        assertEquals(TaskChannel.WHATSAPP, draft.channel)
        assertTrue(draft.whatsappMessage.contains("नमस्ते"))
    }
}
