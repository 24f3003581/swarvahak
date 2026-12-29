package com.swarvahak.app.telecom

import android.telecom.Call
import android.telecom.InCallService
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Low-latency native Android Telecom InCallService.
 * Tracks real call state natively (zero Flutter/RN bridge overhead) when user opts in
 * to SwarVahak call-screening / default-dialer integration.
 */
class SwarVahakInCallService : InCallService() {
    private val callback = object : Call.Callback() {
        override fun onStateChanged(call: Call, state: Int) {
            _activeCallState.value = state
            _activeCaller.value = call.details?.handle?.schemeSpecificPart
        }
    }

    override fun onCallAdded(call: Call) {
        super.onCallAdded(call)
        call.registerCallback(callback)
        _activeCallState.value = call.details?.state ?: Call.STATE_NEW
        _activeCaller.value = call.details?.handle?.schemeSpecificPart
    }

    override fun onCallRemoved(call: Call) {
        call.unregisterCallback(callback)
        _activeCallState.value = Call.STATE_DISCONNECTED
        _activeCaller.value = null
        super.onCallRemoved(call)
    }

    companion object {
        private val _activeCallState = MutableStateFlow(Call.STATE_DISCONNECTED)
        val activeCallState: StateFlow<Int> = _activeCallState

        private val _activeCaller = MutableStateFlow<String?>(null)
        val activeCaller: StateFlow<String?> = _activeCaller
    }
}
