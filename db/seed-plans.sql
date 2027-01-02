-- Authoritative server-side plans for SwarVahak Direct UPI (₹0 gateway fee).
-- Personal own-SIM options are strictly for personal, consented use.
-- Commercial / SMB reminder tiers (from ₹2,499/mo) require TRAI/DLT 1600xx CPaaS routing.

INSERT OR REPLACE INTO plans (
  id, code, title, badge, price_inr, billing_label, short_label, summary, note, availability, active, sort_order, created_at
) VALUES
(
  'managed-wa-relay', 'SWV-WA-01', 'Managed WhatsApp Relay', 'HOSTED RELAY',
  199, '₹199/mo', 'Managed WA Relay',
  '24/7 away reply · no Mac',
  '24/7 hosted QR away auto-reply & scheduled follow-ups — no Mac left on.',
  'early_access', 1, 10, 1798800000
),
(
  'ai-minutes-pack', 'SWV-MIN-01', 'Managed AI Minutes Pack', 'PREPAID PACK',
  299, '₹299 pack', 'AI Minutes (Planned)',
  'No ESP32 · no API key',
  'Planned: prepaid regional voice minutes via compliant cloud telephony (no ESP32, no API key).',
  'early_access', 1, 20, 1798800000
),
(
  'assisted-setup', 'SWV-SUP-01', 'Assisted 1-on-1 Setup', 'ONBOARDING',
  999, '₹999 once', 'Assisted Setup',
  'Done-for-you onboarding',
  'Hands-on setup for Mac Continuity, self-hosted relay, voice tuning & scripts.',
  'ready', 1, 30, 1798800000
),
(
  'esp32-hfp-kit', 'SWV-HW-01', 'Pre-Flashed Classic ESP32 Kit', 'HARDWARE KIT',
  1299, '₹1,299 once', 'Pre-Flashed ESP32 Kit',
  'Plug-and-pair · no flashing',
  'Pre-flashed Classic ESP32-WROOM-32 in enclosure + USB cable (personal consented use).',
  'early_access', 1, 40, 1798800000
);
