"""
Testes de integridade e robustez do pipeline de áudio do VaiVarrer Bot.
Valida:
1. Geração de PCM WAV 44.1kHz 16-bit com conformidade estrita da especificação RIFF/WAVE.
2. Pré-aquecimento da cache de som em memória.
3. Ausência de exceções 'Cannot play asynchronously from memory'.
4. Reprodução síncrona (block=True) e assíncrona (block=False via daemon thread).
5. Eliminação total do som de alerta nativo do Windows (MessageBeep).
"""

import io
import struct
import sys
import time
import unittest
from unittest.mock import patch, MagicMock

# Importar as rotinas de som de main.py
import main


class TestAudioPipeline(unittest.TestCase):
    def setUp(self):
        # Garantir cache aquecida
        main._prewarm_sound_cache()

    def test_sound_events_cached(self):
        """Verifica se todos os 5 eventos estão pré-carregados na cache em memória."""
        expected_events = {"start", "pause", "resume", "stop", "goal"}
        for evt in expected_events:
            self.assertIn(evt, main._SOUND_CACHE, f"Evento '{evt}' deve estar pré-aquecido na cache.")
            wav = main._SOUND_CACHE[evt]
            self.assertIsInstance(wav, bytes, f"O áudio do evento '{evt}' deve ser do tipo bytes.")
            self.assertGreater(len(wav), 1000, f"O buffer WAV de '{evt}' é demasiado curto ({len(wav)} bytes).")

    def test_riff_wave_header_compliance(self):
        """Verifica se os bytes gerados cumprem os parâmetros PCM WAV 44.1kHz 16-bit Mono."""
        for evt in ("start", "pause", "resume", "stop", "goal"):
            data = main._get_sound_bytes(evt)
            self.assertIsNotNone(data)
            self.assertTrue(data.startswith(b"RIFF"), f"Header RIFF ausente no som '{evt}'")

            # Parse do header WAV
            file_size_minus_8 = struct.unpack_from("<I", data, 4)[0]
            self.assertEqual(file_size_minus_8, len(data) - 8, f"Tamanho RIFF incorreto para '{evt}'")

            wave_fmt = data[8:16]
            self.assertEqual(wave_fmt, b"WAVEfmt ", f"Sub-chunk WAVEfmt ausente em '{evt}'")

            subchunk1_size = struct.unpack_from("<I", data, 16)[0]
            self.assertEqual(subchunk1_size, 16, f"Subchunk1Size deve ser 16 para PCM em '{evt}'")

            audio_format = struct.unpack_from("<H", data, 20)[0]
            self.assertEqual(audio_format, 1, f"AudioFormat deve ser 1 (PCM uncompressed) em '{evt}'")

            num_channels = struct.unpack_from("<H", data, 22)[0]
            self.assertEqual(num_channels, 1, f"NumChannels deve ser 1 (mono) em '{evt}'")

            sample_rate = struct.unpack_from("<I", data, 24)[0]
            self.assertEqual(sample_rate, 44100, f"SampleRate deve ser 44100 Hz em '{evt}'")

            bits_per_sample = struct.unpack_from("<H", data, 34)[0]
            self.assertEqual(bits_per_sample, 16, f"BitsPerSample deve ser 16-bit em '{evt}'")

            self.assertEqual(data[36:40], b"data", f"Identificador 'data' ausente em '{evt}'")

    def test_notify_sound_sync_playback(self):
        """Verifica se a reprodução síncrona (block=True) ocorre sem levantar erros."""
        for evt in ("start", "pause", "resume", "stop", "goal"):
            try:
                main.notify_sound(evt, block=True)
            except Exception as e:
                self.fail(f"notify_sound('{evt}', block=True) levantou uma exceção inesperada: {e}")

    def test_notify_sound_async_playback(self):
        """Verifica se a reprodução assíncrona (block=False) dispara threads sem levantar erro de memória."""
        for evt in ("start", "pause", "resume", "stop", "goal"):
            try:
                main.notify_sound(evt, block=False)
            except Exception as e:
                self.fail(f"notify_sound('{evt}', block=False) levantou uma exceção inesperada: {e}")
        time.sleep(0.3)

    def test_no_windows_message_beep_called(self):
        """Garante que a chamada nativa user32.MessageBeep NUNCA é invocada em circunstância alguma."""
        with patch("ctypes.windll.user32.MessageBeep", create=True) as mock_msg_beep:
            for evt in ("start", "pause", "resume", "stop", "goal"):
                main.notify_sound(evt, block=True)
            mock_msg_beep.assert_not_called()

    def test_fallback_to_arcade_beep_on_playsound_failure(self):
        """Valida que, caso PlaySound falhe, o sistema recorre a winsound.Beep com frequências dedicadas."""
        import winsound
        with patch.object(winsound, "PlaySound", side_effect=RuntimeError("Device busy")):
            with patch.object(winsound, "Beep") as mock_beep:
                main.notify_sound("start", block=True)
                mock_beep.assert_any_call(988, 80)
                mock_beep.assert_any_call(1318, 120)

            with patch.object(winsound, "Beep") as mock_beep:
                main.notify_sound("stop", block=True)
                mock_beep.assert_any_call(784, 90)
                mock_beep.assert_any_call(523, 140)

            with patch.object(winsound, "Beep") as mock_beep:
                main.notify_sound("goal", block=True)
                mock_beep.assert_any_call(523, 70)
                mock_beep.assert_any_call(1046, 140)


if __name__ == "__main__":
    unittest.main()
