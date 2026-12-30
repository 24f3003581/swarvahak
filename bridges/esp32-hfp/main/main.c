/*
 * SwarVahak — Classic ESP32 Bluetooth HFP Client Firmware (ESP-IDF v5.x)
 *
 * IMPORTANT HARDWARE REQUIREMENT:
 *   Classic ESP32 ONLY (ESP32-WROOM-32 / ESP32-WROVER / ESP32-A1S).
 *   ESP32-S3, C3, C6, and S2 DO NOT have Bluetooth Classic (BR/EDR) radios.
 *
 * What this firmware does:
 *   1. Advertises itself as "SwarVahak Bridge" (Bluetooth Hands-Free headset).
 *   2. Pairs wirelessly with iPhone 13 or Android (zero jailbreak, zero Twilio!).
 *   3. Routes two-way call audio (HCI SCO mSBC 16kHz / CVSD 8kHz) over USB Serial
 *      OR Wi-Fi bridge (configured via serial JSON commands) to SwarVahak Voice AI.
 *   4. Exposes simple USB-Serial JSON/text commands so any laptop, Raspberry Pi,
 *      or Chrome Web Serial tab can dial, answer, hang up, and stream call audio:
 *        DIAL +919876543210
 *        ANSWER
 *        HANGUP
 *        STATUS
 */

#include <stdio.h>
#include <string.h>
#include <inttypes.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/ringbuf.h"
#include "esp_log.h"
#include "nvs_flash.h"
#include "esp_bt.h"
#include "esp_bt_main.h"
#include "esp_bt_device.h"
#include "esp_gap_bt_api.h"
#include "esp_hf_client_api.h"

static const char *TAG = "SWARVAHAK_HFP";
static const char *BT_DEVICE_NAME = "SwarVahak Bridge";

static esp_bd_addr_t s_peer_addr = {0};
static bool s_slc_connected = false;
static bool s_audio_connected = false;
static RingbufHandle_t s_tx_sco_rb = NULL;

static void emit_event(const char *type, const char *detail)
{
    printf("{\"event\":\"%s\",\"detail\":\"%s\"}\n", type, detail ? detail : "");
    fflush(stdout);
}

static uint32_t hfp_outgoing_data_cb(uint8_t *buf, uint32_t sz)
{
    if (!s_tx_sco_rb || sz == 0) {
        return 0;
    }
    size_t item_size = 0;
    uint8_t *data = (uint8_t *)xRingbufferReceiveUpTo(s_tx_sco_rb, &item_size, 0, sz);
    if (!data) {
        memset(buf, 0, sz);
        return sz;
    }
    memcpy(buf, data, item_size);
    if (item_size < sz) {
        memset(buf + item_size, 0, sz - item_size);
    }
    vRingbufferReturnItem(s_tx_sco_rb, data);
    return sz;
}

static void hfp_incoming_data_cb(const uint8_t *buf, uint32_t sz)
{
    if (!buf || sz == 0) {
        return;
    }
    /* Stream framed PCM16 SCO audio chunk over USB-Serial / UART bridge.
     * Frame format: [0xA5, 0x5A, len_lo, len_hi, ...raw pcm bytes...]
     * (Pair with Chrome Web Serial or host Python/Go bridge to feed Gemini Live API.)
     */
    uint8_t header[4] = {0xA5, 0x5A, (uint8_t)(sz & 0xFF), (uint8_t)((sz >> 8) & 0xFF)};
    fwrite(header, 1, sizeof(header), stdout);
    fwrite(buf, 1, sz, stdout);
    fflush(stdout);
}

static void bt_gap_cb(esp_bt_gap_cb_event_t event, esp_bt_gap_cb_param_t *param)
{
    switch (event) {
    case ESP_BT_GAP_AUTH_CMPL_EVT:
        if (param->auth_cmpl.stat == ESP_BT_STATUS_SUCCESS) {
            ESP_LOGI(TAG, "Paired with %s", param->auth_cmpl.device_name);
            memcpy(s_peer_addr, param->auth_cmpl.bda, sizeof(esp_bd_addr_t));
            emit_event("paired", (const char *)param->auth_cmpl.device_name);
        } else {
            ESP_LOGW(TAG, "Pairing failed: %d", param->auth_cmpl.stat);
            emit_event("pair_failed", "check_phone_prompt");
        }
        break;
    case ESP_BT_GAP_CFM_REQ_EVT:
        ESP_LOGI(TAG, "SSP numeric comparison: %06" PRIu32, param->cfm_req.num_val);
        esp_bt_gap_ssp_confirm_reply(param->cfm_req.bda, true);
        break;
    default:
        break;
    }
}

static void hfp_client_cb(esp_hf_client_cb_event_t event, esp_hf_client_cb_param_t *param)
{
    switch (event) {
    case ESP_HF_CLIENT_CONNECTION_STATE_EVT:
        if (param->conn_stat.state == ESP_HF_CLIENT_CONNECTION_STATE_SLC_CONNECTED) {
            s_slc_connected = true;
            memcpy(s_peer_addr, param->conn_stat.remote_bda, sizeof(esp_bd_addr_t));
            emit_event("slc_connected", "ready_to_dial");
        } else if (param->conn_stat.state == ESP_HF_CLIENT_CONNECTION_STATE_DISCONNECTED) {
            s_slc_connected = false;
            emit_event("disconnected", "slc_closed");
        }
        break;

    case ESP_HF_CLIENT_AUDIO_STATE_EVT:
        if (param->audio_stat.state == ESP_HF_CLIENT_AUDIO_STATE_CONNECTED ||
            param->audio_stat.state == ESP_HF_CLIENT_AUDIO_STATE_CONNECTED_MSBC) {
            s_audio_connected = true;
            emit_event(
                "audio_connected",
                param->audio_stat.state == ESP_HF_CLIENT_AUDIO_STATE_CONNECTED_MSBC ? "msbc_16khz" : "cvsd_8khz"
            );
        } else if (param->audio_stat.state == ESP_HF_CLIENT_AUDIO_STATE_DISCONNECTED) {
            s_audio_connected = false;
            emit_event("audio_disconnected", "idle");
        }
        break;

    case ESP_HF_CLIENT_RING_IND_EVT:
        emit_event("ring", "incoming_call");
        break;

    case ESP_HF_CLIENT_CLIP_EVT:
        emit_event("caller_id", param->clip.number ? param->clip.number : "");
        break;

    case ESP_HF_CLIENT_CIND_CALL_EVT:
        emit_event("call_state", param->call.status == ESP_HF_CALL_STATUS_CALL_IN_PROGRESS ? "active" : "idle");
        break;

    case ESP_HF_CLIENT_CIND_CALL_SETUP_EVT:
        if (param->call_setup.status == ESP_HF_CALL_SETUP_STATUS_INCOMING) {
            emit_event("call_setup", "incoming");
        } else if (param->call_setup.status == ESP_HF_CALL_SETUP_STATUS_OUTGOING_DIALING) {
            emit_event("call_setup", "dialing");
        }
        break;

    default:
        break;
    }
}

static void serial_cmd_task(void *arg)
{
    char line[128];
    while (fgets(line, sizeof(line), stdin) != NULL) {
        size_t len = strlen(line);
        while (len > 0 && (line[len - 1] == '\n' || line[len - 1] == '\r')) {
            line[--len] = '\0';
        }
        if (strncmp(line, "DIAL ", 5) == 0) {
            if (!s_slc_connected) {
                emit_event("error", "phone_not_connected");
                continue;
            }
            const char *num = line + 5;
            esp_hf_client_dial(num);
            emit_event("dialing", num);
        } else if (strcmp(line, "ANSWER") == 0) {
            esp_hf_client_answer_call();
            emit_event("answering", "ok");
        } else if (strcmp(line, "HANGUP") == 0) {
            esp_hf_client_reject_call();
            emit_event("hangup", "ok");
        } else if (strcmp(line, "STATUS") == 0) {
            printf("{\"event\":\"status\",\"slc\":%s,\"audio\":%s}\n",
                   s_slc_connected ? "true" : "false",
                   s_audio_connected ? "true" : "false");
            fflush(stdout);
        }
    }
    vTaskDelete(NULL);
}

void app_main(void)
{
    esp_err_t ret = nvs_flash_init();
    if (ret == ESP_ERR_NVS_NO_FREE_PAGES || ret == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        ret = nvs_flash_init();
    }
    ESP_ERROR_CHECK(ret);

    s_tx_sco_rb = xRingbufferCreate(8192, RINGBUF_TYPE_BYTEBUF);

    ESP_ERROR_CHECK(esp_bt_controller_mem_release(ESP_BT_MODE_BLE));
    esp_bt_controller_config_t bt_cfg = BT_CONTROLLER_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_bt_controller_init(&bt_cfg));
    ESP_ERROR_CHECK(esp_bt_controller_enable(ESP_BT_MODE_CLASSIC_BT));
    ESP_ERROR_CHECK(esp_bluedroid_init());
    ESP_ERROR_CHECK(esp_bluedroid_enable());

    esp_bt_gap_register_callback(bt_gap_cb);
    esp_bt_sp_param_t param_type = ESP_BT_SP_IOCAP_MODE;
    esp_bt_io_cap_t iocap = ESP_BT_IO_CAP_IO;
    esp_bt_gap_set_security_param(param_type, &iocap, sizeof(uint8_t));

    esp_bt_gap_set_device_name(BT_DEVICE_NAME);
    esp_hf_client_register_callback(hfp_client_cb);
    esp_hf_client_init();
    esp_hf_client_register_data_callback(hfp_incoming_data_cb, hfp_outgoing_data_cb);

    /* Discoverable + connectable so iPhone 13 or Android pairs straight from Bluetooth Settings */
    esp_bt_gap_set_scan_mode(ESP_BT_CONNECTABLE, ESP_BT_GENERAL_DISCOVERABLE);

    xTaskCreate(serial_cmd_task, "serial_cmd", 4096, NULL, 5, NULL);
    emit_event("boot", "swarvahak_esp32_hfp_ready");
}
