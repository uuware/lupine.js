package com.uuware.lupine

import java.text.Collator
import java.text.DateFormat
import java.text.Normalizer
import java.util.Date
import java.util.Locale

/** Hermes is part of liblupine.so. */
internal fun loadHermes() {}

/** What it asks about languages (android_unicode.cpp). */
internal object Unicode {
  @JvmStatic fun compare(a: String, b: String) = Collator.getInstance().compare(a, b)

  @JvmStatic fun date(ms: Double, date: Boolean, time: Boolean): String {
    val format =
      if (date && time) DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.MEDIUM)
      else if (date) DateFormat.getDateInstance(DateFormat.MEDIUM)
      else DateFormat.getTimeInstance(DateFormat.MEDIUM)
    return format.format(Date(ms.toLong()))
  }

  @JvmStatic fun case(text: String, upper: Boolean, locale: Boolean): String {
    val l = if (locale) Locale.getDefault() else Locale.ROOT
    return if (upper) text.uppercase(l) else text.lowercase(l)
  }

  @JvmStatic fun normalize(text: String, form: Int): String = Normalizer.normalize(text, listOf(Normalizer.Form.NFC, Normalizer.Form.NFD, Normalizer.Form.NFKC, Normalizer.Form.NFKD)[form])
}
