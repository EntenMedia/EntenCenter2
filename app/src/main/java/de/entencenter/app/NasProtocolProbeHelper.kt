package de.entencenter.app

import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

object NasProtocolProbeHelper {

    fun cleanHost(raw: String): String {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return ""
        val noScheme = trimmed.replace(Regex("^[a-zA-Z][a-zA-Z0-9+.-]*://"), "")
        val hostPort = noScheme.substringBefore('/')
        return if (hostPort.startsWith("[")) {
            hostPort.substringAfter("[").substringBefore("]")
        } else {
            hostPort.substringBefore(":")
        }.trim()
    }

    fun isStrictPrivateOrLanIp(ip: String): Boolean {
        val clean = ip.trim().removePrefix("[").removeSuffix("]").lowercase(Locale.US)
        if (clean.isEmpty()) return false
        if (clean == "127.0.0.1" || clean == "::1" || clean.startsWith("127.")) return true
        if (clean.startsWith("10.") || clean.startsWith("192.168.") || clean.startsWith("169.254.")) return true
        if (clean.startsWith("172.")) {
            val parts = clean.split(".")
            val second = parts.getOrNull(1)?.toIntOrNull() ?: -1
            if (parts.size == 4 && second in 16..31) return true
        }
        return clean.startsWith("fc") || clean.startsWith("fd") || clean.startsWith("fe80:")
    }

    fun isLocalLanTargetStrict(hostname: String, resolvedIp: String?): Boolean {
        val lower = hostname.trim().removePrefix("[").removeSuffix("]").lowercase(Locale.US)
        if (
            lower == "localhost" ||
            lower.endsWith(".local") ||
            lower.endsWith(".box") ||
            lower.endsWith(".fritz.nas") ||
            lower.endsWith(".lan") ||
            lower.endsWith(".home")
        ) {
            return true
        }
        if (isStrictPrivateOrLanIp(lower)) return true
        if (!resolvedIp.isNullOrBlank() && isStrictPrivateOrLanIp(resolvedIp)) return true
        return false
    }

    private fun extractShareName(shareOrPath: String?): String {
        val cleaned = (shareOrPath ?: "").trim().replace('\\', '/').trimStart('/')
        if (cleaned.isEmpty()) return ""
        return cleaned.substringBefore('/').trim()
    }

    private fun isoNowUtc(): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date())
    }

    // -----------------------------------------------------------------------
    // Pure Kotlin MD4 + HMAC-MD5 + NTLMv2 for real SMB2/3 verification
    // -----------------------------------------------------------------------
    private fun md4(input: ByteArray): ByteArray {
        val bitLen = input.size.toLong() * 8L
        val padLen = (56 - ((input.size + 1) % 64) + 64) % 64
        val buf = ByteArray(input.size + 1 + padLen + 8)
        System.arraycopy(input, 0, buf, 0, input.size)
        buf[input.size] = 0x80.toByte()
        for (i in 0 until 8) {
            buf[buf.size - 8 + i] = ((bitLen ushr (i * 8)) and 0xFFL).toByte()
        }

        var a = 0x67452301
        var b = 0xEFCDAB89.toInt()
        var c = 0x98BADCFE.toInt()
        var d = 0x10325476

        fun rotl(x: Int, s: Int): Int = (x shl s) or (x ushr (32 - s))
        fun f(x: Int, y: Int, z: Int): Int = (x and y) or (x.inv() and z)
        fun g(x: Int, y: Int, z: Int): Int = (x and y) or (x and z) or (y and z)
        fun h(x: Int, y: Int, z: Int): Int = x xor y xor z

        val x = IntArray(16)
        var off = 0
        while (off < buf.size) {
            for (j in 0 until 16) {
                val idx = off + j * 4
                x[j] = (buf[idx].toInt() and 0xFF) or
                    ((buf[idx + 1].toInt() and 0xFF) shl 8) or
                    ((buf[idx + 2].toInt() and 0xFF) shl 16) or
                    ((buf[idx + 3].toInt() and 0xFF) shl 24)
            }
            val aa = a; val bb = b; val cc = c; val dd = d
            val s1 = intArrayOf(3, 7, 11, 19)
            for (k in 0 until 16) {
                val sh = s1[k % 4]
                when (k % 4) {
                    0 -> a = rotl(a + f(b, c, d) + x[k], sh)
                    1 -> d = rotl(d + f(a, b, c) + x[k], sh)
                    2 -> c = rotl(c + f(d, a, b) + x[k], sh)
                    else -> b = rotl(b + f(c, d, a) + x[k], sh)
                }
            }
            val r2 = intArrayOf(0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15)
            val s2 = intArrayOf(3, 5, 9, 13)
            for (k in 0 until 16) {
                val idx = r2[k]
                val sh = s2[k % 4]
                val k2 = 0x5A827999
                when (k % 4) {
                    0 -> a = rotl(a + g(b, c, d) + x[idx] + k2, sh)
                    1 -> d = rotl(d + g(a, b, c) + x[idx] + k2, sh)
                    2 -> c = rotl(c + g(d, a, b) + x[idx] + k2, sh)
                    else -> b = rotl(b + g(c, d, a) + x[idx] + k2, sh)
                }
            }
            val r3 = intArrayOf(0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15)
            val s3 = intArrayOf(3, 9, 11, 15)
            for (k in 0 until 16) {
                val idx = r3[k]
                val sh = s3[k % 4]
                val k3 = 0x6ED9EBA1
                when (k % 4) {
                    0 -> a = rotl(a + h(b, c, d) + x[idx] + k3, sh)
                    1 -> d = rotl(d + h(a, b, c) + x[idx] + k3, sh)
                    2 -> c = rotl(c + h(d, a, b) + x[idx] + k3, sh)
                    else -> b = rotl(b + h(c, d, a) + x[idx] + k3, sh)
                }
            }
            a += aa; b += bb; c += cc; d += dd
            off += 64
        }

        val out = ByteArray(16)
        val vals = intArrayOf(a, b, c, d)
        for (i in 0 until 4) {
            out[i * 4] = (vals[i] and 0xFF).toByte()
            out[i * 4 + 1] = ((vals[i] ushr 8) and 0xFF).toByte()
            out[i * 4 + 2] = ((vals[i] ushr 16) and 0xFF).toByte()
            out[i * 4 + 3] = ((vals[i] ushr 24) and 0xFF).toByte()
        }
        return out
    }

    private fun hmacMd5(key: ByteArray, data: ByteArray): ByteArray {
        val mac = Mac.getInstance("HmacMD5")
        mac.init(SecretKeySpec(key, "HmacMD5"))
        return mac.doFinal(data)
    }

    private fun writeUInt16LE(buf: ByteArray, off: Int, value: Int) {
        buf[off] = (value and 0xFF).toByte()
        buf[off + 1] = ((value ushr 8) and 0xFF).toByte()
    }

    private fun writeUInt32LE(buf: ByteArray, off: Int, value: Long) {
        buf[off] = (value and 0xFFL).toByte()
        buf[off + 1] = ((value ushr 8) and 0xFFL).toByte()
        buf[off + 2] = ((value ushr 16) and 0xFFL).toByte()
        buf[off + 3] = ((value ushr 24) and 0xFFL).toByte()
    }

    private fun writeUInt64LE(buf: ByteArray, off: Int, value: Long) {
        for (i in 0 until 8) {
            buf[off + i] = ((value ushr (i * 8)) and 0xFFL).toByte()
        }
    }

    private fun readUInt16LE(buf: ByteArray, off: Int): Int {
        return (buf[off].toInt() and 0xFF) or ((buf[off + 1].toInt() and 0xFF) shl 8)
    }

    private fun readUInt32LE(buf: ByteArray, off: Int): Long {
        return ((buf[off].toLong() and 0xFFL) or
            ((buf[off + 1].toLong() and 0xFFL) shl 8) or
            ((buf[off + 2].toLong() and 0xFFL) shl 16) or
            ((buf[off + 3].toLong() and 0xFFL) shl 24))
    }

    private fun readUInt64LE(buf: ByteArray, off: Int): Long {
        var acc = 0L
        for (i in 0 until 8) {
            acc = acc or ((buf[off + i].toLong() and 0xFFL) shl (i * 8))
        }
        return acc
    }

    private fun derLength(len: Int): ByteArray {
        return when {
            len < 128 -> byteArrayOf(len.toByte())
            len < 256 -> byteArrayOf(0x81.toByte(), len.toByte())
            else -> byteArrayOf(0x82.toByte(), ((len ushr 8) and 0xFF).toByte(), (len and 0xFF).toByte())
        }
    }

    private fun derWrap(tag: Int, content: ByteArray): ByteArray {
        val l = derLength(content.size)
        return byteArrayOf(tag.toByte()) + l + content
    }

    private fun buildNtlmType1(): ByteArray {
        val flags = 0x00000001L or 0x00000004L or 0x00000200L or 0x00008000L or 0x00080000L or 0x02000000L
        val buf = ByteArray(40)
        "NTLMSSP\u0000".toByteArray(Charsets.US_ASCII).copyInto(buf, 0)
        writeUInt32LE(buf, 8, 1L)
        writeUInt32LE(buf, 12, flags)
        buf[32] = 6; buf[33] = 1
        writeUInt16LE(buf, 34, 7601)
        writeUInt32LE(buf, 36, 0x0F000000L)
        return buf
    }

    private fun parseNtlmType2(secBuf: ByteArray): Triple<ByteArray, String, ByteArray>? {
        val sig = "NTLMSSP\u0000".toByteArray(Charsets.US_ASCII)
        var idx = -1
        for (i in 0..(secBuf.size - sig.size)) {
            var match = true
            for (j in sig.indices) {
                if (secBuf[i + j] != sig[j]) { match = false; break }
            }
            if (match) { idx = i; break }
        }
        if (idx < 0 || idx + 32 > secBuf.size) return null
        val msg = secBuf.copyOfRange(idx, secBuf.size)
        if (readUInt32LE(msg, 8) != 2L) return null
        val targetLen = readUInt16LE(msg, 12)
        val targetOff = readUInt32LE(msg, 16).toInt()
        val flags = readUInt32LE(msg, 20)
        val challenge = msg.copyOfRange(24, 32)
        val targetName = if (targetLen > 0 && targetOff + targetLen <= msg.size) {
            String(msg, targetOff, targetLen, if ((flags and 1L) != 0L) Charsets.UTF_16LE else Charsets.US_ASCII)
        } else ""
        var targetInfo = ByteArray(0)
        if (msg.size >= 48) {
            val infoLen = readUInt16LE(msg, 40)
            val infoOff = readUInt32LE(msg, 44).toInt()
            if (infoLen > 0 && infoOff + infoLen <= msg.size) {
                targetInfo = msg.copyOfRange(infoOff, infoOff + infoLen)
            }
        }
        return Triple(challenge, targetName, targetInfo)
    }

    private fun buildNtlmType3(
        username: String,
        password: String,
        domain: String,
        serverChallenge: ByteArray,
        targetName: String,
        targetInfo: ByteArray
    ): ByteArray {
        val domStr = domain.ifEmpty { targetName }
        val userBytes = username.toByteArray(Charsets.UTF_16LE)
        val domBytes = domStr.toByteArray(Charsets.UTF_16LE)
        val wsBytes = "ENTENCENTER".toByteArray(Charsets.UTF_16LE)

        val ntHash = md4(password.toByteArray(Charsets.UTF_16LE))
        val userDom = (username.uppercase(Locale.US) + domStr.uppercase(Locale.US)).toByteArray(Charsets.UTF_16LE)
        val ntlmv2Key = hmacMd5(ntHash, userDom)

        val fileTime = (System.currentTimeMillis() + 11644473600000L) * 10000L
        val clientChal = ByteArray(8).apply { SecureRandom().nextBytes(this) }

        val blobHeader = ByteArray(28)
        writeUInt32LE(blobHeader, 0, 0x00000101L)
        writeUInt64LE(blobHeader, 8, fileTime)
        clientChal.copyInto(blobHeader, 16)
        val infoBytes = if (targetInfo.isNotEmpty()) targetInfo else ByteArray(4)
        val blob = blobHeader + infoBytes + ByteArray(4)

        val ntProof = hmacMd5(ntlmv2Key, serverChallenge + blob)
        val ntResp = ntProof + blob
        val lmResp = hmacMd5(ntlmv2Key, serverChallenge + clientChal) + clientChal

        val headerLen = 72
        val oDom = headerLen
        val oUser = oDom + domBytes.size
        val oWs = oUser + userBytes.size
        val oLm = oWs + wsBytes.size
        val oNt = oLm + lmResp.size
        val total = oNt + ntResp.size

        val out = ByteArray(total)
        "NTLMSSP\u0000".toByteArray(Charsets.US_ASCII).copyInto(out, 0)
        writeUInt32LE(out, 8, 3L)
        writeUInt16LE(out, 12, lmResp.size); writeUInt16LE(out, 14, lmResp.size); writeUInt32LE(out, 16, oLm.toLong())
        writeUInt16LE(out, 20, ntResp.size); writeUInt16LE(out, 22, ntResp.size); writeUInt32LE(out, 24, oNt.toLong())
        writeUInt16LE(out, 28, domBytes.size); writeUInt16LE(out, 30, domBytes.size); writeUInt32LE(out, 32, oDom.toLong())
        writeUInt16LE(out, 36, userBytes.size); writeUInt16LE(out, 38, userBytes.size); writeUInt32LE(out, 40, oUser.toLong())
        writeUInt16LE(out, 44, wsBytes.size); writeUInt16LE(out, 46, wsBytes.size); writeUInt32LE(out, 48, oWs.toLong())
        writeUInt32LE(out, 56, total.toLong())
        writeUInt32LE(out, 60, 0x00088201L)
        out[64] = 6; out[65] = 1
        writeUInt16LE(out, 66, 7601)
        writeUInt32LE(out, 68, 0x0F000000L)
        domBytes.copyInto(out, oDom)
        userBytes.copyInto(out, oUser)
        wsBytes.copyInto(out, oWs)
        lmResp.copyInto(out, oLm)
        ntResp.copyInto(out, oNt)
        return out
    }

    private fun wrapNetBios(payload: ByteArray): ByteArray {
        val hdr = byteArrayOf(
            0x00,
            ((payload.size ushr 16) and 0xFF).toByte(),
            ((payload.size ushr 8) and 0xFF).toByte(),
            (payload.size and 0xFF).toByte()
        )
        return hdr + payload
    }

    private fun readNetBiosFrame(input: InputStream): ByteArray? {
        val hdr = ByteArray(4)
        var read = 0
        while (read < 4) {
            val r = input.read(hdr, read, 4 - read)
            if (r <= 0) return null
            read += r
        }
        val len = ((hdr[1].toInt() and 0xFF) shl 16) or ((hdr[2].toInt() and 0xFF) shl 8) or (hdr[3].toInt() and 0xFF)
        if (len <= 0 || len > 4 * 1024 * 1024) return null
        val body = ByteArray(len)
        var got = 0
        while (got < len) {
            val r = input.read(body, got, len - got)
            if (r <= 0) return null
            got += r
        }
        return body
    }

    private fun buildSmb2Header(command: Int, msgId: Long, sessionId: Long = 0L): ByteArray {
        val h = ByteArray(64)
        h[0] = 0xFE.toByte(); h[1] = 'S'.code.toByte(); h[2] = 'M'.code.toByte(); h[3] = 'B'.code.toByte()
        writeUInt16LE(h, 4, 64)
        writeUInt16LE(h, 6, 1)
        writeUInt16LE(h, 12, command)
        writeUInt16LE(h, 14, 1)
        writeUInt64LE(h, 24, msgId)
        writeUInt64LE(h, 40, sessionId)
        return h
    }

    private fun formatDialect(d: Int): String = when (d) {
        0x0202 -> "SMB 2.0.2"
        0x0210 -> "SMB 2.1"
        0x0300 -> "SMB 3.0"
        0x0302 -> "SMB 3.0.2"
        0x0311 -> "SMB 3.1.1"
        0x02FF -> "SMB 2.x"
        else -> "SMB 0x${d.toString(16)}"
    }

    private fun explainNtStatus(status: Long, shareName: String): String {
        val hex = "0x${status.toString(16).uppercase(Locale.US).padStart(8, '0')}"
        return when (status) {
            0xC000006DL, 0xC000006AL -> "SMB-Anmeldung abgelehnt ($hex): Benutzername oder Passwort falsch."
            0xC0000022L -> "SMB-Zugriff verweigert ($hex): Fehlendes NAS-Leserecht (z. B. „Zugang zu NAS-Inhalten“)."
            0xC00000CCL -> "SMB-Freigabe „$shareName“ nicht gefunden ($hex)."
            0xC0000072L, 0xC000006EL -> "SMB-Konto deaktiviert oder eingeschränkt ($hex)."
            else -> "SMB-Fehler $hex bei Anmeldung oder Freigabeprüfung."
        }
    }

    fun probeSmb23(
        hostname: String,
        resolvedIp: String,
        port: Int,
        isLan: Boolean,
        scope: String,
        username: String = "",
        password: String = "",
        domain: String = "",
        shareOrPath: String = "",
        timeoutMs: Int = 3500
    ): JSONObject {
        val t0 = System.currentTimeMillis()
        val out = JSONObject()
            .put("protocol", "smb")
            .put("port", port)
            .put("priority", 1)
            .put("label", "SMB 2/3")
            .put("role", "file_access")
            .put("useTls", false)

        if (!isLan && scope != "vpn") {
            return out
                .put("tcpOpen", false)
                .put("protocolVerified", false)
                .put("authVerified", false)
                .put("authAttempted", false)
                .put("blockedByVpnPolicy", true)
                .put("latencyMs", JSONObject.NULL)
                .put("errorCode", "SMB_INTERNET_BLOCKED")
                .put("message", "SMB über das öffentliche Internet ist blockiert. Nutze VPN oder WebDAV HTTPS / SFTP.")
                .put("warning", "Externes SMB ausschließlich über VPN erlaubt.")
        }

        val hasCreds = username.isNotBlank() && password.isNotEmpty()
        var socket: Socket? = null
        return try {
            socket = Socket().apply {
                soTimeout = timeoutMs
                connect(InetSocketAddress(resolvedIp, port), timeoutMs)
            }
            val output = socket.getOutputStream()
            val input = BufferedInputStream(socket.getInputStream())

            // SMB2 NEGOTIATE (NO SMB1!)
            val dialects = intArrayOf(0x0202, 0x0210, 0x0300, 0x0302, 0x0311)
            val body = ByteArray(36 + dialects.size * 2)
            writeUInt16LE(body, 0, 36)
            writeUInt16LE(body, 2, dialects.size)
            writeUInt16LE(body, 4, 1)
            writeUInt32LE(body, 8, 1L)
            ByteArray(16).apply { SecureRandom().nextBytes(this) }.copyInto(body, 12)
            dialects.forEachIndexed { idx, d -> writeUInt16LE(body, 36 + idx * 2, d) }

            output.write(wrapNetBios(buildSmb2Header(0, 0L) + body))
            output.flush()

            val resp = readNetBiosFrame(input) ?: return out
                .put("tcpOpen", true)
                .put("protocolVerified", false)
                .put("authVerified", false)
                .put("authAttempted", false)
                .put("errorCode", "SMB_NO_RESPONSE")
                .put("message", "Port $port liefert keine gültige SMB 2/3-Antwort.")

            if (resp.size >= 4 && resp[0] == 0xFF.toByte() && resp[1] == 'S'.code.toByte() && resp[2] == 'M'.code.toByte()) {
                return out
                    .put("tcpOpen", true)
                    .put("protocolVerified", false)
                    .put("authVerified", false)
                    .put("authAttempted", false)
                    .put("smbDialect", "SMB 1.0 (Abgelehnt)")
                    .put("smb1Rejected", true)
                    .put("latencyMs", (System.currentTimeMillis() - t0).coerceAtLeast(1L))
                    .put("errorCode", "SMB1_REJECTED")
                    .put("message", "Veraltetes SMB 1 erkannt — aus Sicherheitsgründen blockiert. Bitte SMB 2/3 aktivieren.")
            }

            if (resp.size < 70 || resp[0] != 0xFE.toByte() || resp[1] != 'S'.code.toByte()) {
                return out
                    .put("tcpOpen", true)
                    .put("protocolVerified", false)
                    .put("authVerified", false)
                    .put("authAttempted", false)
                    .put("errorCode", "NOT_SMB2_SERVER")
                    .put("message", "Port $port ist offen, antwortet aber nicht als SMB 2/3-Dienst.")
            }

            val negStatus = readUInt32LE(resp, 8)
            if (negStatus != 0L) {
                return out
                    .put("tcpOpen", true)
                    .put("protocolVerified", false)
                    .put("authVerified", false)
                    .put("authAttempted", false)
                    .put("errorCode", "SMB_NEG_ERR")
                    .put("message", explainNtStatus(negStatus, ""))
            }

            val dialect = formatDialect(readUInt16LE(resp, 68))
            val shareName = extractShareName(shareOrPath)
            if (!hasCreds) {
                return out
                    .put("tcpOpen", true)
                    .put("protocolVerified", true)
                    .put("authVerified", false)
                    .put("authAttempted", false)
                    .put("smbDialect", dialect)
                    .put("smb1Rejected", false)
                    .put("latencyMs", (System.currentTimeMillis() - t0).coerceAtLeast(1L))
                    .put("message", "$dialect auf $hostname:$port bestätigt.")
            }

            // Type 1
            val spnego1 = derWrap(
                0x60,
                byteArrayOf(0x06, 0x06, 0x2B, 0x06, 0x01, 0x05, 0x05, 0x02) +
                    derWrap(
                        0xA0,
                        derWrap(
                            0x30,
                            derWrap(0xA0, derWrap(0x30, byteArrayOf(0x06, 0x0A, 0x2B, 0x06, 0x01, 0x04, 0x01, 0x82.toByte(), 0x37, 0x02, 0x02, 0x0A))) +
                                derWrap(0xA2, derWrap(0x04, buildNtlmType1()))
                        )
                    )
            )
            val ss1 = ByteArray(24)
            writeUInt16LE(ss1, 0, 25); ss1[3] = 1
            writeUInt16LE(ss1, 12, 88); writeUInt16LE(ss1, 14, spnego1.size)
            output.write(wrapNetBios(buildSmb2Header(1, 1L) + ss1 + spnego1))
            output.flush()

            val resp1 = readNetBiosFrame(input) ?: throw Exception("Keine SMB Session-Antwort")
            val status1 = readUInt32LE(resp1, 8)
            val sessionId = readUInt64LE(resp1, 40)
            if (status1 != 0xC0000016L) {
                return out
                    .put("tcpOpen", true)
                    .put("protocolVerified", true)
                    .put("authVerified", status1 == 0L)
                    .put("authAttempted", true)
                    .put("smbDialect", dialect)
                    .put("latencyMs", (System.currentTimeMillis() - t0).coerceAtLeast(1L))
                    .put("errorCode", if (status1 == 0L) JSONObject.NULL else "NTSTATUS_${status1.toString(16)}")
                    .put("message", if (status1 == 0L) "$dialect Anmeldung OK." else explainNtStatus(status1, shareName))
            }

            val off1 = readUInt16LE(resp1, 68)
            val len1 = readUInt16LE(resp1, 70)
            val sec1 = if (off1 >= 64 && off1 + len1 <= resp1.size) resp1.copyOfRange(off1, off1 + len1) else resp1.copyOfRange(64, resp1.size)
            val type2 = parseNtlmType2(sec1) ?: throw Exception("NTLM-Challenge fehlt")

            val type3 = buildNtlmType3(username.trim(), password, domain.trim(), type2.first, type2.second, type2.third)
            val spnego3 = derWrap(0xA1, derWrap(0x30, derWrap(0xA2, derWrap(0x04, type3))))
            val ss3 = ByteArray(24)
            writeUInt16LE(ss3, 0, 25); ss3[3] = 1
            writeUInt16LE(ss3, 12, 88); writeUInt16LE(ss3, 14, spnego3.size)
            output.write(wrapNetBios(buildSmb2Header(1, 2L, sessionId) + ss3 + spnego3))
            output.flush()

            val resp2 = readNetBiosFrame(input) ?: throw Exception("Keine SMB Auth-Antwort")
            val status2 = readUInt32LE(resp2, 8)
            if (status2 != 0L) {
                return out
                    .put("tcpOpen", true)
                    .put("protocolVerified", true)
                    .put("authVerified", false)
                    .put("authAttempted", true)
                    .put("smbDialect", dialect)
                    .put("latencyMs", (System.currentTimeMillis() - t0).coerceAtLeast(1L))
                    .put("errorCode", "NTSTATUS_${status2.toString(16).uppercase(Locale.US)}")
                    .put("message", explainNtStatus(status2, shareName))
            }

            // TreeConnect auf Share bzw. IPC$
            var shareVerified = false
            var shareWarn: String? = null
            val targetUnc = if (shareName.isNotEmpty() && shareName != "/" && shareName != "EntenCenter-Backend") {
                "\\\\$hostname\\$shareName"
            } else {
                "\\\\$hostname\\IPC$"
            }
            val uncBytes = targetUnc.toByteArray(Charsets.UTF_16LE)
            val tc = ByteArray(8)
            writeUInt16LE(tc, 0, 9)
            writeUInt16LE(tc, 4, 72)
            writeUInt16LE(tc, 6, uncBytes.size)
            val tcHdr = buildSmb2Header(3, 3L, sessionId)
            output.write(wrapNetBios(tcHdr + tc + uncBytes))
            output.flush()
            val tcResp = readNetBiosFrame(input)
            if (tcResp != null && tcResp.size >= 64) {
                val tcStatus = readUInt32LE(tcResp, 8)
                if (tcStatus == 0L) shareVerified = true else shareWarn = explainNtStatus(tcStatus, shareName)
            }

            out
                .put("tcpOpen", true)
                .put("protocolVerified", true)
                .put("authVerified", true)
                .put("authAttempted", true)
                .put("shareVerified", shareVerified)
                .put("smbDialect", dialect)
                .put("smb1Rejected", false)
                .put("latencyMs", (System.currentTimeMillis() - t0).coerceAtLeast(1L))
                .put("warning", shareWarn ?: JSONObject.NULL)
                .put("message", shareWarn ?: "$dialect Anmeldung & Freigabe bestätigt.")
        } catch (e: Exception) {
            out
                .put("tcpOpen", false)
                .put("protocolVerified", false)
                .put("authVerified", false)
                .put("authAttempted", hasCreds)
                .put("latencyMs", JSONObject.NULL)
                .put("errorCode", "SMB_UNREACHABLE")
                .put("message", "SMB-Port $port auf $hostname nicht erreichbar (${e.message ?: "Fehler"}).")
        } finally {
            try { socket?.close() } catch (_: Exception) {}
        }
    }

    fun probeSftp(hostname: String, resolvedIp: String, port: Int = 22, timeoutMs: Int = 2500): JSONObject {
        val t0 = System.currentTimeMillis()
        val out = JSONObject()
            .put("protocol", "sftp")
            .put("port", port)
            .put("priority", 3)
            .put("label", "SFTP / SSH")
            .put("role", "file_access")
            .put("useTls", true)

        var sock: Socket? = null
        return try {
            sock = Socket().apply {
                soTimeout = timeoutMs
                connect(InetSocketAddress(resolvedIp, port), timeoutMs)
            }
            val line = sock.getInputStream().bufferedReader(Charsets.UTF_8).readLine()?.trim() ?: ""
            val verified = line.startsWith("SSH-2.0-")
            out
                .put("tcpOpen", true)
                .put("protocolVerified", verified)
                .put("authVerified", false)
                .put("authAttempted", false)
                .put("serverBanner", line)
                .put("latencyMs", (System.currentTimeMillis() - t0).coerceAtLeast(1L))
                .put("errorCode", if (verified) JSONObject.NULL else "NOT_SSH2")
                .put("message", if (verified) "SFTP/SSH-2.0 bestätigt ($line)." else "Port $port liefert kein SSH-2.0 Banner.")
        } catch (e: Exception) {
            out
                .put("tcpOpen", false)
                .put("protocolVerified", false)
                .put("authVerified", false)
                .put("authAttempted", false)
                .put("latencyMs", JSONObject.NULL)
                .put("errorCode", "SFTP_UNREACHABLE")
                .put("message", "SFTP-Port $port auf $hostname nicht erreichbar (${e.message ?: "Fehler"}). ")
        } finally {
            try { sock?.close() } catch (_: Exception) {}
        }
    }

    fun probeWebDav(
        hostname: String,
        port: Int,
        useTls: Boolean,
        path: String,
        username: String,
        password: String,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): JSONObject {
        val t0 = System.currentTimeMillis()
        val scheme = if (useTls) "https" else "http"
        val cleanPath = if (path.startsWith("/")) path else "/$path"
        val hasCreds = username.isNotBlank() && password.isNotEmpty()
        val out = JSONObject()
            .put("protocol", "webdav")
            .put("port", port)
            .put("priority", 2)
            .put("label", if (useTls) "WebDAV (HTTPS)" else "WebDAV (HTTP)")
            .put("role", "file_access")
            .put("useTls", useTls)

        return try {
            val conn = (URL("$scheme://$hostname:$port$cleanPath").openConnection() as HttpURLConnection).apply {
                configureTrust?.invoke(this)
                requestMethod = "OPTIONS"
                connectTimeout = 2800
                readTimeout = 2800
                instanceFollowRedirects = false
                if (hasCreds) {
                    val token = Base64.encodeToString("$username:$password".toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
                    setRequestProperty("Authorization", "Basic $token")
                }
            }
            try {
                val code = conn.responseCode
                val davHdr = conn.getHeaderField("DAV") ?: ""
                val allowHdr = (conn.getHeaderField("Allow") ?: "").uppercase(Locale.US)
                val verified = davHdr.isNotEmpty() || allowHdr.contains("PROPFIND") || code == 207 || code == 401
                val mismatch = (code == 400 || code == 404) && !verified
                out
                    .put("tcpOpen", true)
                    .put("protocolVerified", verified)
                    .put("authVerified", hasCreds && verified && code in 200..299)
                    .put("authAttempted", hasCreds)
                    .put("endpointMismatch", mismatch)
                    .put("httpStatus", code)
                    .put("latencyMs", (System.currentTimeMillis() - t0).coerceAtLeast(1L))
                    .put("errorCode", if (code == 401) "WEBDAV_AUTH_REQUIRED" else if (!verified) "NOT_WEBDAV" else JSONObject.NULL)
                    .put(
                        "message",
                        when {
                            code == 401 -> "WebDAV ($scheme:$port) bestätigt — Zugangsdaten erforderlich."
                            verified -> "WebDAV ($scheme:$port) erfolgreich verifiziert (HTTP $code)."
                            else -> "Port $port liefert HTTP $code ohne WebDAV-Header."
                        }
                    )
            } finally {
                conn.disconnect()
            }
        } catch (e: Exception) {
            out
                .put("tcpOpen", false)
                .put("protocolVerified", false)
                .put("authVerified", false)
                .put("authAttempted", hasCreds)
                .put("latencyMs", JSONObject.NULL)
                .put("errorCode", "WEBDAV_UNREACHABLE")
                .put("message", "WebDAV ($scheme://$hostname:$port) nicht erreichbar (${e.message ?: "Fehler"}). ")
        }
    }

    fun probeFtps(
        hostname: String,
        resolvedIp: String,
        port: Int,
        isLan: Boolean,
        scope: String,
        username: String = "",
        password: String = ""
    ): JSONObject {
        val t0 = System.currentTimeMillis()
        val hasCreds = username.isNotBlank() && password.isNotEmpty()
        val out = JSONObject()
            .put("protocol", "ftps")
            .put("port", port)
            .put("priority", 4)
            .put("label", "FTP / FTPS")
            .put("role", "file_access")
            .put("useTls", port == 990)

        var sock: Socket? = null
        return try {
            sock = Socket().apply {
                soTimeout = 2500
                connect(InetSocketAddress(resolvedIp, port), 2500)
            }
            val reader = sock.getInputStream().bufferedReader(Charsets.UTF_8)
            val greet = reader.readLine() ?: ""
            val verified = greet.startsWith("220")
            if (!verified) {
                return out
                    .put("tcpOpen", true)
                    .put("protocolVerified", false)
                    .put("authVerified", false)
                    .put("authAttempted", false)
                    .put("errorCode", "NOT_FTP")
                    .put("message", "Port $port liefert kein FTP 220-Greeting.")
            }

            val writer = sock.getOutputStream().bufferedWriter(Charsets.UTF_8)
            writer.write("AUTH TLS\r\n"); writer.flush()
            val tlsResp = reader.readLine() ?: ""
            val hasTls = tlsResp.startsWith("234")
            if (!hasTls && !isLan && scope != "vpn" && hasCreds) {
                return out
                    .put("tcpOpen", true)
                    .put("protocolVerified", true)
                    .put("authVerified", false)
                    .put("authAttempted", false)
                    .put("blockedByVpnPolicy", true)
                    .put("errorCode", "FTP_PLAINTEXT_BLOCKED")
                    .put("message", "Unverschlüsseltes FTP über öffentliches Internet blockiert.")
            }
            writer.write("QUIT\r\n"); writer.flush()
            out
                .put("tcpOpen", true)
                .put("protocolVerified", true)
                .put("useTls", hasTls)
                .put("authVerified", false)
                .put("authAttempted", hasCreds)
                .put("serverBanner", greet)
                .put("latencyMs", (System.currentTimeMillis() - t0).coerceAtLeast(1L))
                .put("message", "${if (hasTls) "FTPS (TLS)" else "FTP"} auf Port $port bestätigt.")
        } catch (e: Exception) {
            out
                .put("tcpOpen", false)
                .put("protocolVerified", false)
                .put("authVerified", false)
                .put("authAttempted", hasCreds)
                .put("latencyMs", JSONObject.NULL)
                .put("errorCode", "FTPS_UNREACHABLE")
                .put("message", "FTP/FTPS-Port $port nicht erreichbar (${e.message ?: "Fehler"}). ")
        } finally {
            try { sock?.close() } catch (_: Exception) {}
        }
    }

    fun probeUniversalNasJson(
        requestJson: String,
        allowLocalSelfSignedTls: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): String {
        val started = System.currentTimeMillis()
        val req = try { JSONObject(requestJson) } catch (_: Exception) { JSONObject() }
        val rawHost = req.optString("host", "").trim()
        val hostname = cleanHost(rawHost)
        val requestedScope = req.optString("scope", "")
        val requestedProto = req.optString("protocol", "")
        val explicitPort = req.optInt("port", 0)
        val username = req.optString("username", "").trim()
        val password = req.optString("password", "").ifEmpty { req.optString("secret", "") }
        val shareOrPath = req.optString("shareOrPath", "/")
        val domain = req.optString("domainOrWorkgroup", "")
        val useTls = if (req.has("useTls")) req.optBoolean("useTls", true) else true

        if (hostname.isEmpty()) {
            return JSONObject()
                .put("ok", false)
                .put("host", "")
                .put("userFriendlySummary", "Bitte gültige NAS-Adresse eingeben.")
                .put("resultsByPriority", JSONArray())
                .put("errors", JSONArray().put("Kein Hostname angegeben."))
                .put("executedOn", "android_native")
                .put("measuredAt", isoNowUtc())
                .put("durationMs", 1)
                .toString()
        }

        val resolvedIp = try {
            InetAddress.getByName(hostname).hostAddress ?: hostname
        } catch (e: Exception) {
            return JSONObject()
                .put("ok", false)
                .put("host", hostname)
                .put("resolvedIp", JSONObject.NULL)
                .put("isLan", isLocalLanTargetStrict(hostname, null))
                .put("scope", requestedScope.ifBlank { "lan" })
                .put("vpnRequiredForSmb", false)
                .put("detectedVendor", "standard_nas")
                .put("vendorLabel", "Standard-NAS")
                .put("entenCenterDetected", false)
                .put("resultsByPriority", JSONArray())
                .put("errors", JSONArray().put("DNS fehlgeschlagen: ${e.message ?: hostname}"))
                .put("userFriendlySummary", "DNS-Auflösung für \"$hostname\" fehlgeschlagen.")
                .put("executedOn", "android_native")
                .put("measuredAt", isoNowUtc())
                .put("durationMs", (System.currentTimeMillis() - started).coerceAtLeast(1L))
                .toString()
        }

        val isLan = isLocalLanTargetStrict(hostname, resolvedIp)
        val scope = requestedScope.ifBlank { if (isLan) "lan" else "internet" }

        val pool = Executors.newFixedThreadPool(6)
        val smbPort = if (requestedProto == "smb" && explicitPort > 0) explicitPort else 445
        val davPort = if (requestedProto == "webdav" && explicitPort > 0) explicitPort else if (useTls) 5006 else 5005
        val sftpPort = if (requestedProto == "sftp" && explicitPort > 0) explicitPort else 22
        val ftpPort = if (requestedProto == "ftps" && explicitPort > 0) explicitPort else 21

        val fSmb = pool.submit<JSONObject> {
            probeSmb23(hostname, resolvedIp, smbPort, isLan, scope, username, password, domain, shareOrPath)
        }
        val fDav = pool.submit<JSONObject> {
            probeWebDav(hostname, davPort, useTls, shareOrPath, username, password, configureTrust)
        }
        val fSftp = pool.submit<JSONObject> { probeSftp(hostname, resolvedIp, sftpPort) }
        val fFtp = pool.submit<JSONObject> { probeFtps(hostname, resolvedIp, ftpPort, isLan, scope, username, password) }
        val fFritz = pool.submit<JSONObject?> {
            FritzBoxSessionHelper.probeLoginSid(resolvedIp, allowLocalSelfSignedTls, configureTrust)
        }

        val results = mutableListOf<JSONObject>()
        var smbRes = JSONObject()
        var fritzProbe: JSONObject? = null
        try {
            smbRes = fSmb.get(5000, TimeUnit.MILLISECONDS)
            results.add(smbRes)
            results.add(fDav.get(5000, TimeUnit.MILLISECONDS))
            results.add(fSftp.get(4000, TimeUnit.MILLISECONDS))
            results.add(fFtp.get(4000, TimeUnit.MILLISECONDS))
            fritzProbe = fFritz.get(3500, TimeUnit.MILLISECONDS)
        } catch (_: Exception) {
        } finally {
            pool.shutdownNow()
        }

        val isFritz = fritzProbe?.optBoolean("detected", false) == true || hostname.contains("fritz", true)
        var fritzTracks: JSONObject? = null
        if (isFritz) {
            var webAuth = false
            var webErr: String? = null
            if (fritzProbe?.optBoolean("detected", false) == true && (password.isNotEmpty() || !fritzProbe.optBoolean("requiresAuth", true))) {
                val sidRes = JSONObject(
                    FritzBoxSessionHelper.authenticateAndReuseSid(
                        JSONObject().put("host", hostname).put("username", username).put("password", password).put("useTls", useTls).toString(),
                        allowLocalSelfSignedTls,
                        configureTrust
                    )
                )
                webAuth = sidRes.optBoolean("ok", false)
                if (!webAuth) webErr = sidRes.optString("error", null)
            }
            val smbOk = smbRes.optBoolean("authVerified", false)
            val mismatchWarn = if (webAuth && !smbOk) {
                "WebUI Challenge-Response (SID) erfolgreich, aber direkter SMB-Dateizugriff (:445) fehlgeschlagen."
            } else null
            fritzTracks = JSONObject()
                .put("detected", true)
                .put("friendlyName", fritzProbe?.optString("friendlyName", "AVM FRITZ!Box") ?: "AVM FRITZ!Box")
                .put(
                    "webuiSid",
                    JSONObject()
                        .put("reachable", fritzProbe?.optBoolean("detected", false) ?: false)
                        .put("authenticated", webAuth)
                        .put("scheme", if (fritzProbe?.optBoolean("httpsAvailable", false) == true && useTls) "https" else "http")
                        .put("port", if (fritzProbe?.optBoolean("httpsAvailable", false) == true && useTls) 443 else 80)
                        .put("error", webErr ?: JSONObject.NULL)
                )
                .put(
                    "smbAccess",
                    JSONObject()
                        .put("reachable", smbRes.optBoolean("tcpOpen", false))
                        .put("protocolVerified", smbRes.optBoolean("protocolVerified", false))
                        .put("authVerified", smbOk)
                        .put("shareVerified", smbRes.optBoolean("shareVerified", false))
                        .put("dialect", smbRes.opt("smbDialect") ?: JSONObject.NULL)
                        .put("smb1Rejected", smbRes.optBoolean("smb1Rejected", false))
                        .put("shareName", extractShareName(shareOrPath).ifEmpty { "FRITZ.NAS" })
                        .put("error", if (smbOk) JSONObject.NULL else smbRes.optString("message", ""))
                        .put(
                            "permissionHint",
                            if (webAuth && !smbOk) "FRITZ!Box-Benutzer benötigt „Zugang zu NAS-Inhalten“ sowie SMBv2/3." else JSONObject.NULL
                        )
                )
                .put(
                    "tr064",
                    JSONObject()
                        .put("reachable", fritzProbe?.optBoolean("tr064Available", false) ?: false)
                        .put("port", 49000)
                        .put("useTls", false)
                        .put("friendlyName", fritzProbe?.opt("friendlyName") ?: JSONObject.NULL)
                )
                .put(
                    "upnpMediaOnly",
                    JSONObject()
                        .put("reachable", fritzProbe?.optBoolean("tr064Available", false) ?: false)
                        .put("port", 49000)
                        .put("mediaOnlyNote", "UPnP/DLNA dient ausschließlich zur Medienwiedergabe, nicht für direkten SMB-Dateizugriff.")
                )
                .put("mismatchWarning", mismatchWarn ?: JSONObject.NULL)
        }

        val sorted = results.sortedBy { it.optInt("priority", 99) }
        val arr = JSONArray().apply { sorted.forEach { put(it) } }
        val best = sorted.firstOrNull {
            it.optString("role") == "file_access" &&
                it.optBoolean("protocolVerified", false) &&
                !it.optBoolean("smb1Rejected", false) &&
                !it.optBoolean("blockedByVpnPolicy", false)
        }
        val vendor = if (isFritz) "avm_fritzbox" else "standard_nas"
        val vendorLabel = if (isFritz) "AVM FRITZ!Box / FRITZ!NAS" else "Standard-NAS"

        return JSONObject()
            .put("ok", best != null)
            .put("host", hostname)
            .put("resolvedIp", resolvedIp)
            .put("isLan", isLan)
            .put("scope", scope)
            .put("vpnRequiredForSmb", !isLan && scope != "vpn")
            .put("detectedVendor", vendor)
            .put("vendorLabel", vendorLabel)
            .put("entenCenterDetected", false)
            .put("recommendedProtocol", best?.optString("protocol") ?: JSONObject.NULL)
            .put("recommendedPort", best?.optInt("port") ?: JSONObject.NULL)
            .put("resultsByPriority", arr)
            .put("fritzTracks", fritzTracks ?: JSONObject.NULL)
            .put(
                "userFriendlySummary",
                if (best != null) {
                    "$vendorLabel ($resolvedIp): Empfohlen ${best.optString("label")} (:${best.optInt("port")})"
                } else {
                    "Kein verifiziertes NAS-Dateiprotokoll auf $hostname ($resolvedIp) gefunden."
                }
            )
            .put("errors", JSONArray())
            .put("measuredAt", isoNowUtc())
            .put("durationMs", (System.currentTimeMillis() - started).coerceAtLeast(1L))
            .put("executedOn", "android_native")
            .toString()
    }

    fun testSingleProtocolJson(
        requestJson: String,
        allowLocalSelfSignedTls: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): String {
        val req = try { JSONObject(requestJson) } catch (_: Exception) { JSONObject() }
        val protocol = req.optString("protocol", "smb").trim().lowercase(Locale.US)
        val rawHost = req.optString("host", "").trim()
        val hostname = cleanHost(rawHost)
        val port = req.optInt("port", 0)
        val scopeOverride = req.optString("scope", "")
        val username = req.optString("username", "").trim()
        val password = req.optString("password", "").ifEmpty { req.optString("secret", "") }
        val shareOrPath = req.optString("shareOrPath", "/")
        val domain = req.optString("domainOrWorkgroup", "")
        val useTls = if (req.has("useTls")) req.optBoolean("useTls", true) else true

        if (hostname.isEmpty()) {
            return JSONObject()
                .put("protocol", protocol)
                .put("protocolVerified", false)
                .put("authVerified", false)
                .put("message", "Kein NAS-Hostname angegeben.")
                .toString()
        }

        val resolvedIp = try {
            InetAddress.getByName(hostname).hostAddress ?: hostname
        } catch (e: Exception) {
            return JSONObject()
                .put("protocol", protocol)
                .put("protocolVerified", false)
                .put("authVerified", false)
                .put("resolvedIp", JSONObject.NULL)
                .put("message", "DNS-Auflösung für \"$hostname\" fehlgeschlagen (${e.message ?: "Host unbekannt"}).")
                .toString()
        }

        val isLan = isLocalLanTargetStrict(hostname, resolvedIp)
        val scope = scopeOverride.ifBlank { if (isLan) "lan" else "internet" }

        val res = when (protocol) {
            "smb" -> probeSmb23(hostname, resolvedIp, if (port > 0) port else 445, isLan, scope, username, password, domain, shareOrPath)
            "webdav" -> probeWebDav(hostname, if (port > 0) port else if (useTls) 5006 else 5005, useTls, shareOrPath, username, password, configureTrust)
            "sftp" -> probeSftp(hostname, resolvedIp, if (port > 0) port else 22)
            "ftps" -> probeFtps(hostname, resolvedIp, if (port > 0) port else 21, isLan, scope, username, password)
            else -> {
                val full = JSONObject(probeUniversalNasJson(requestJson, allowLocalSelfSignedTls, configureTrust))
                val arr = full.optJSONArray("resultsByPriority")
                var match: JSONObject? = null
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val item = arr.optJSONObject(i)
                        if (item?.optString("protocol") == protocol) {
                            match = item; break
                        }
                    }
                }
                (match ?: JSONObject()
                    .put("protocol", protocol)
                    .put("port", port)
                    .put("protocolVerified", false)
                    .put("authVerified", false)
                    .put("message", "Kein verifizierter $protocol-Endpunkt unter $hostname gefunden."))
                    .put("fritzTracks", full.opt("fritzTracks") ?: JSONObject.NULL)
            }
        }
        res.put("resolvedIp", resolvedIp).put("isLan", isLan)
        return res.toString()
    }
}
