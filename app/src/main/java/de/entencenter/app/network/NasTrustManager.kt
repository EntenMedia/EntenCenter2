package de.entencenter.app.network

import android.content.Context
import de.entencenter.app.FritzBoxSessionHelper
import java.io.ByteArrayInputStream
import java.net.HttpURLConnection
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

data class ParsedPemCertificateDetails(
    val subject: String,
    val issuer: String,
    val subjectAltName: String?,
    val fingerprint256: String,
    val serialNumber: String,
    val validFrom: String,
    val validTo: String,
    val isExpired: Boolean,
    val isCa: Boolean,
    val pem: String
)

object NasTrustManager {
    const val PREFS_NAME = "entencenter_prefs"
    const val KEY_SERVER_URL = "server_url"
    const val KEY_PREFERRED_ALT_PORT = "preferred_alt_port"
    const val KEY_ONBOARDING_BUFFER = "onboarding_buffer_json"
    const val KEY_SHARED_NAS_CERT_PEM = "shared_nas_cert_pem"
    const val KEY_ALLOW_LOCAL_SELF_SIGNED_TLS = "allow_local_self_signed_tls"

    fun isAllowLocalSelfSignedTlsEnabled(context: Context): Boolean {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_ALLOW_LOCAL_SELF_SIGNED_TLS, true)
    }

    fun setAllowLocalSelfSignedTls(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ALLOW_LOCAL_SELF_SIGNED_TLS, enabled)
            .apply()
    }

    fun getSharedNasCertificatePem(context: Context): String {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_SHARED_NAS_CERT_PEM, "") ?: ""
    }

    fun setSharedNasCertificatePem(context: Context, pem: String?) {
        val clean = pem?.trim() ?: ""
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .apply {
                if (clean.isEmpty()) remove(KEY_SHARED_NAS_CERT_PEM)
                else putString(KEY_SHARED_NAS_CERT_PEM, clean)
            }
            .apply()
    }

    fun parseUploadedNasCertificates(pem: String): List<X509Certificate> {
        if (pem.isBlank()) return emptyList()
        return try {
            val cf = CertificateFactory.getInstance("X.509")
            cf.generateCertificates(ByteArrayInputStream(pem.toByteArray(Charsets.UTF_8)))
                .filterIsInstance<X509Certificate>()
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun parseCertificateDetails(pem: String): ParsedPemCertificateDetails? {
        val cert = parseUploadedNasCertificates(pem).firstOrNull() ?: return null
        val isoFmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
        val sanList = try {
            cert.subjectAlternativeNames?.mapNotNull { entry ->
                entry.getOrNull(1)?.toString()
            }?.joinToString(", ")?.takeIf { it.isNotBlank() }
        } catch (_: Exception) {
            null
        }
        return ParsedPemCertificateDetails(
            subject = cert.subjectX500Principal?.name ?: cert.subjectDN?.name ?: "Unbekannt",
            issuer = cert.issuerX500Principal?.name ?: cert.issuerDN?.name ?: "Unbekannt",
            subjectAltName = sanList,
            fingerprint256 = sha256HexOfCert(cert),
            serialNumber = cert.serialNumber?.toString(16)?.uppercase(Locale.US) ?: "-",
            validFrom = isoFmt.format(cert.notBefore ?: Date()),
            validTo = isoFmt.format(cert.notAfter ?: Date()),
            isExpired = cert.notAfter?.before(Date()) == true,
            isCa = cert.basicConstraints >= 0,
            pem = pem.trim()
        )
    }

    fun sha256HexOfCert(cert: X509Certificate): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(cert.encoded)
        return digest.joinToString(":") { "%02X".format(it) }
    }

    fun isCertificateTrustedBySharedNasPem(
        peerCert: X509Certificate,
        uploadedCerts: List<X509Certificate>
    ): Boolean {
        if (uploadedCerts.isEmpty()) return false
        val peerFp = sha256HexOfCert(peerCert)
        for (uploaded in uploadedCerts) {
            if (sha256HexOfCert(uploaded) == peerFp) {
                return true
            }
            try {
                peerCert.verify(uploaded.publicKey)
                return true
            } catch (_: Exception) {
            }
        }
        return false
    }

    fun applySharedNasTrustIfHttps(context: Context, conn: HttpURLConnection) {
        if (conn !is HttpsURLConnection) return
        val targetHost = conn.url?.host ?: ""
        val allowLocalSelfSigned =
            isAllowLocalSelfSignedTlsEnabled(context) && FritzBoxSessionHelper.isLocalLanHost(targetHost)
        val pem = getSharedNasCertificatePem(context)
        val uploadedCerts = parseUploadedNasCertificates(pem)
        if (uploadedCerts.isEmpty() && !allowLocalSelfSigned) return

        try {
            val defaultTmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
            defaultTmf.init(null as KeyStore?)
            val systemTm = defaultTmf.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull()

            var customTm: X509TrustManager? = null
            if (uploadedCerts.isNotEmpty()) {
                val customKs = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
                    load(null, null)
                    uploadedCerts.forEachIndexed { idx, cert ->
                        setCertificateEntry("nas_cert_$idx", cert)
                    }
                }
                val customTmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
                customTmf.init(customKs)
                customTm = customTmf.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull()
            }

            val compositeTm = object : X509TrustManager {
                override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {
                    systemTm?.checkClientTrusted(chain, authType)
                }

                override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
                    if (chain.isNullOrEmpty()) throw CertificateException("Leere Zertifikatskette")
                    try {
                        systemTm?.checkServerTrusted(chain, authType)
                        return
                    } catch (_: Exception) {
                    }
                    if (customTm != null) {
                        try {
                            customTm.checkServerTrusted(chain, authType)
                            return
                        } catch (_: Exception) {
                        }
                    }
                    if (uploadedCerts.isNotEmpty() && isCertificateTrustedBySharedNasPem(chain[0], uploadedCerts)) {
                        return
                    }
                    if (allowLocalSelfSigned) {
                        return
                    }
                    throw CertificateException("Server-Zertifikat stimmt nicht mit dem NAS-Sicherheitszertifikat überein.")
                }

                override fun getAcceptedIssuers(): Array<X509Certificate> {
                    val combined = mutableListOf<X509Certificate>()
                    systemTm?.acceptedIssuers?.let { combined.addAll(it) }
                    combined.addAll(uploadedCerts)
                    return combined.toTypedArray()
                }
            }

            val sslCtx = SSLContext.getInstance("TLS")
            sslCtx.init(null, arrayOf(compositeTm), null)
            conn.sslSocketFactory = sslCtx.socketFactory

            val defaultVerifier = HttpsURLConnection.getDefaultHostnameVerifier()
            conn.hostnameVerifier = HostnameVerifier { hostname, session ->
                if (defaultVerifier.verify(hostname, session)) return@HostnameVerifier true
                if (isAllowLocalSelfSignedTlsEnabled(context) && FritzBoxSessionHelper.isLocalLanHost(hostname)) {
                    return@HostnameVerifier true
                }
                try {
                    val peerCert = session.peerCertificates.firstOrNull() as? X509Certificate
                    peerCert != null && uploadedCerts.isNotEmpty() && isCertificateTrustedBySharedNasPem(peerCert, uploadedCerts)
                } catch (_: Exception) {
                    false
                }
            }
        } catch (_: Exception) {
        }
    }
}
