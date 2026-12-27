import unittest, game

class GameTest(unittest.TestCase):
    def test_answers_are_hidden(self):
        self.assertNotIn("answer", game.public(0))

    def test_needs_fix_and_reason(self):
        self.assertFalse(game.check(0, 1, "no idea")["solved"])
        self.assertTrue(game.check(0, 1, "the connection is never returned")["solved"])

    def test_no_hints_on_last_level(self):
        self.assertIsNone(game.hint(1, 0))

if __name__ == "__main__":
    unittest.main()
