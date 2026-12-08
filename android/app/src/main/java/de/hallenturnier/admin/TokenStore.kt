package de.hallenturnier.admin

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Speichert den GitHub-Token verschlüsselt.
 * Der Schlüssel liegt im Android-Keystore (Hardware, nicht exportierbar) –
 * selbst wer die App-Daten kopiert, kann den Token damit nicht lesen.
 */
class TokenStore(context: Context) {

    private val prefs = context.getSharedPreferences("sicher", Context.MODE_PRIVATE)

    private fun schluessel(): SecretKey {
        val ks = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }

        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
        gen.init(
            KeyGenParameterSpec.Builder(
                ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    @Synchronized
    fun speichern(token: String) {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, schluessel())
        val verschluesselt = cipher.doFinal(token.toByteArray(Charsets.UTF_8))
        prefs.edit()
            .putString("iv", Base64.getEncoder().encodeToString(cipher.iv))
            .putString("token", Base64.getEncoder().encodeToString(verschluesselt))
            .apply()
    }

    @Synchronized
    fun laden(): String? {
        val iv = prefs.getString("iv", null) ?: return null
        val daten = prefs.getString("token", null) ?: return null
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(
                Cipher.DECRYPT_MODE,
                schluessel(),
                GCMParameterSpec(128, Base64.getDecoder().decode(iv))
            )
            String(cipher.doFinal(Base64.getDecoder().decode(daten)), Charsets.UTF_8)
        } catch (e: Exception) {
            null
        }
    }

    @Synchronized
    fun loeschen() {
        prefs.edit().clear().apply()
        runCatching {
            KeyStore.getInstance(KEYSTORE).apply { load(null) }.deleteEntry(ALIAS)
        }
    }

    private companion object {
        const val KEYSTORE = "AndroidKeyStore"
        const val ALIAS = "github-token"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
    }
}
