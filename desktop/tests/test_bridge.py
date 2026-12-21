import io
import json
import threading
import unittest

from jarvis.electron_bridge import Observer, Wire


class BridgeTests(unittest.TestCase):
    def test_wire_thread_safety(self):
        output = io.StringIO()
        wire = Wire(output)
        threads = [
            threading.Thread(target=lambda i=i: wire.emit(id=i, response={"ok": True}))
            for i in range(30)
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        rows = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual({row["id"] for row in rows}, set(range(30)))

    def test_observer_emits_real_state_and_transcript(self):
        output = io.StringIO()
        observer = Observer(Wire(output))
        observer.on_state("listening")
        observer.on_transcript("voce", "Olá")
        observer.on_tool("open_app", False)
        messages = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(messages[0], {"event": "state", "state": "listening"})
        self.assertEqual(messages[1]["text"], "Olá")
        self.assertFalse(messages[2]["ok"])


if __name__ == "__main__":
    unittest.main()
