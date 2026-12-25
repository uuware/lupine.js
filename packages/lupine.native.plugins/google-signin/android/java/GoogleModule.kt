package com.uuware.lupine.google

import android.os.CancellationSignal
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.uuware.lupine.Module
import com.uuware.lupine.ModuleHost
import com.uuware.lupine.text

class GoogleModule(host: ModuleHost) : Module(host) {
  override val area get() = "google"

  // signIn(web client id, iOS client id, nonce) -> id token
  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    val manager = CredentialManager.create(host.activity)
    when (name) {
      "signIn" -> {
        val request = GetCredentialRequest.Builder().addCredentialOption(GetSignInWithGoogleOption.Builder(args.text(0)).apply { args.text(2).takeIf { it.isNotEmpty() }?.let { setNonce(it) } }.build()).build()
        manager.getCredentialAsync(host.activity, request, CancellationSignal(), host.activity.mainExecutor, object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
          override fun onResult(result: GetCredentialResponse) = answer(true, GoogleIdTokenCredential.createFrom(result.credential.data).idToken)
          override fun onError(e: GetCredentialException) = answer(false, if (e is GetCredentialCancellationException) "cancelled" else e.message ?: e.type)
        })
      }
      "signOut" -> manager.clearCredentialStateAsync(ClearCredentialStateRequest(), CancellationSignal(), host.activity.mainExecutor, object : CredentialManagerCallback<Void?, ClearCredentialException> {
        override fun onResult(result: Void?) = answer(true, null)
        override fun onError(e: ClearCredentialException) = answer(true, null)
      })
      else -> return false
    }
    return true
  }
}
