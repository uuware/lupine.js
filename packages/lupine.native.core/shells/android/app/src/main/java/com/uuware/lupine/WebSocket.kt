package com.uuware.lupine

import android.os.Handler
import android.os.Looper
import android.security.NetworkSecurityPolicy
import android.util.Base64
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.Executors
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory
import kotlin.concurrent.thread

/** WebSocket (RFC 6455), see src/websocket.ts. */
internal class WebSockets(host: ModuleHost) : Module(host) {
  override val area = "ws"
  private val main = Handler(Looper.getMainLooper())
  private val open = HashMap<Int, Connection>()

  override fun call(name: String, args: Array<Any?>, answer: (ok: Boolean, value: Any?) -> Unit): Boolean {
    val id = args.number(0).toInt()
    when (name) {
      "open" -> {
        val c = Connection(URI(args.text(1)), args.text(2), id)
        open[id] = c
        thread(name = "lupine.ws") { c.run() }
      }
      "send" -> (args[1] as? ByteArray)?.let { open[id]?.send(BINARY, it) } ?: open[id]?.send(TEXT, args.text(1).toByteArray())
      "close" -> open[id]?.close(args.number(1).toInt(), args.text(2))
      else -> return false
    }
    answer(true, null)
    return true
  }

  private fun emit(payload: Any) = main.post { host.emit("ws", payload) }

  private inner class Connection(private val uri: URI, private val protocols: String, private val id: Int) {
    private val writer = Executors.newSingleThreadExecutor()
    private val random = SecureRandom()
    @Volatile private var socket: Socket? = null
    @Volatile private var closing = false
    @Volatile private var ready = false

    fun run() {
      var end = "1006,0,"
      try {
        val input = connect()
        end = read(input)
      } catch (e: Throwable) {
        emit("$id,error,${e.message ?: e}")
      }
      writer.shutdown()
      socket?.close()
      main.post {
        open.remove(id)
        host.emit("ws", "$id,close,$end")
      }
    }

    private fun connect(): DataInputStream {
      val host = uri.host ?: throw Exception("bad url: $uri")
      val secure = uri.scheme.equals("wss", true)
      if (!secure && !NetworkSecurityPolicy.getInstance().isCleartextTrafficPermitted(host)) throw Exception("cleartext traffic to $host is not permitted")
      val port = if (uri.port > 0) uri.port else if (secure) 443 else 80
      val plain = Socket().also { socket = it }
      plain.connect(InetSocketAddress(host, port), 30000)
      plain.tcpNoDelay = true
      plain.soTimeout = 30000 // until it is open
      if (secure) socket = ((SSLSocketFactory.getDefault() as SSLSocketFactory).createSocket(plain, host, port, true) as SSLSocket).apply {
        // without it, a certificate of any other host would do
        sslParameters = sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" }
        startHandshake()
      }
      val socket = socket!!
      val key = Base64.encodeToString(ByteArray(16).also { random.nextBytes(it) }, Base64.NO_WRAP)
      val path = (uri.rawPath.orEmpty().ifEmpty { "/" }) + (uri.rawQuery?.let { "?$it" } ?: "")
      val place = (if (':' in host && !host.startsWith('[')) "[$host]" else host) + if (uri.port > 0) ":${uri.port}" else ""
      socket.getOutputStream().write(
        ("GET $path HTTP/1.1\r\nHost: $place\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: $key\r\nSec-WebSocket-Version: 13\r\n" +
          (if (protocols.isEmpty()) "" else "Sec-WebSocket-Protocol: $protocols\r\n") + "\r\n").toByteArray()
      )
      val input = DataInputStream(BufferedInputStream(socket.getInputStream()))
      val status = line(input)
      if (status.split(' ').getOrNull(1) != "101") throw Exception("no WebSocket: $status")
      val headers = HashMap<String, String>()
      while (true) {
        val text = line(input)
        if (text.isEmpty()) break
        if (headers.size > 200) throw Exception("the answer is too long")
        headers[text.substringBefore(':').trim().lowercase()] = text.substringAfter(':').trim()
      }
      val accept = Base64.encodeToString(MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray()), Base64.NO_WRAP)
      if (headers["sec-websocket-accept"] != accept) throw Exception("not the answer of a WebSocket")
      val protocol = headers["sec-websocket-protocol"] ?: ""
      if (protocol.isNotEmpty() && protocol !in protocols.split(", ")) throw Exception("unknown protocol $protocol")
      socket.soTimeout = 0
      ready = true
      emit("$id,open,$protocol")
      return input
    }

    private fun line(input: DataInputStream): String {
      val bytes = ByteArrayOutputStream()
      while (true) {
        val b = input.readUnsignedByte()
        if (b == '\n'.code) return bytes.toString("ISO-8859-1").trimEnd('\r')
        if (bytes.size() > 16384) throw Exception("the answer is too long")
        bytes.write(b)
      }
    }

    /** until it is closed: code, clean, reason */
    private fun read(input: DataInputStream): String {
      val message = ByteArrayOutputStream()
      var kind = 0
      while (true) {
        val first = input.readUnsignedByte()
        val second = input.readUnsignedByte()
        val opcode = first and 15
        val size = when (val n = second and 127) {
          126 -> input.readUnsignedShort().toLong()
          127 -> input.readLong()
          else -> n.toLong()
        }
        // no extensions, servers don't mask, control frames are short and whole
        if (first and 0x70 != 0 || second and 128 != 0 || (opcode >= 8 && (size > 125 || first and 128 == 0))) return fail(1002, "protocol error")
        if (size < 0 || size > MAX - message.size()) return fail(1009, "the message is too large")
        val data = ByteArray(size.toInt()).also { input.readFully(it) }
        when (opcode) {
          CLOSE -> {
            val code = if (data.size >= 2) (data[0].toInt() and 255 shl 8) or (data[1].toInt() and 255) else 1005
            val reason = if (data.size > 2) String(data, 2, data.size - 2) else ""
            if (!closing) frame(CLOSE, data)
            writer.shutdown()
            writer.awaitTermination(2, java.util.concurrent.TimeUnit.SECONDS)
            return "$code,1,$reason"
          }
          PING -> frame(PONG, data)
          PONG -> {}
          CONTINUATION, TEXT, BINARY -> {
            if ((opcode == CONTINUATION) != (kind != 0)) return fail(1002, "protocol error")
            if (opcode != CONTINUATION) kind = opcode
            message.write(data)
            if (first and 128 != 0) {
              val all = message.toByteArray()
              emit(if (kind == TEXT) "$id,text,${String(all)}" else ByteBuffer.allocate(4 + all.size).order(ByteOrder.LITTLE_ENDIAN).putInt(id).put(all).array())
              message.reset()
              kind = 0
            }
          }
          else -> return fail(1002, "protocol error")
        }
      }
    }

    private fun fail(code: Int, reason: String): String {
      emit("$id,error,$reason")
      close(code, reason)
      writer.shutdown()
      writer.awaitTermination(2, java.util.concurrent.TimeUnit.SECONDS)
      return "1006,0,"
    }

    fun send(opcode: Int, data: ByteArray) {
      if (!closing) frame(opcode, data)
    }

    fun close(code: Int, reason: String) {
      if (closing) return
      closing = true
      if (!ready) return socket?.close() ?: Unit
      frame(CLOSE, byteArrayOf((code shr 8).toByte(), code.toByte()) + reason.toByteArray())
      // a server that doesn't answer
      main.postDelayed({ socket?.close() }, 5000)
    }

    private fun frame(opcode: Int, data: ByteArray) {
      try {
        writer.execute { write(opcode, data) }
      } catch (e: java.util.concurrent.RejectedExecutionException) {
        // it is closed
      }
    }

    private fun write(opcode: Int, data: ByteArray) {
      val mask = ByteArray(4).also { random.nextBytes(it) }
      val out = ByteBuffer.allocate(14 + data.size)
      out.put((0x80 or opcode).toByte())
      when {
        data.size < 126 -> out.put((0x80 or data.size).toByte())
        data.size < 65536 -> out.put(0xfe.toByte()).putShort(data.size.toShort())
        else -> out.put(0xff.toByte()).putLong(data.size.toLong())
      }
      out.put(mask)
      for (i in data.indices) out.put((data[i].toInt() xor mask[i and 3].toInt()).toByte())
      try {
        socket?.getOutputStream()?.write(out.array(), 0, out.position())
      } catch (e: java.io.IOException) {
        socket?.close() // the reader tells
      }
    }
  }

  private companion object {
    const val CONTINUATION = 0
    const val TEXT = 1
    const val BINARY = 2
    const val CLOSE = 8
    const val PING = 9
    const val PONG = 10
    const val MAX = 64L shl 20
  }
}
