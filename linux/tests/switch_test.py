"""The `sheen` command, in folders of its own: installing, falling back, updating from a repository, and long commands."""
import importlib.machinery
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True
TOOL = Path(__file__).resolve().parents[1] / "tools/switch"
loader = importlib.machinery.SourceFileLoader("switch", str(TOOL))
switch = importlib.util.module_from_spec(importlib.util.spec_from_loader("switch", loader))
loader.exec_module(switch)


class Case(unittest.TestCase):
    loader = "loader"

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        names = {"XDG_DATA_HOME": "data", "XDG_BIN_HOME": "bin", "XDG_CACHE_HOME": "cache", "XDG_STATE_HOME": "state", "XDG_RUNTIME_DIR": "run"}
        env = mock.patch.dict(os.environ, {name: str(self.home / sub) for name, sub in names.items()})
        env.start()
        self.addCleanup(env.stop)

    def source(self, words="one"):
        extension = self.home / "source/linux/extension"
        extension.mkdir(parents=True, exist_ok=True)
        for name, text in {"extension.js": self.loader, "metadata.json": "{}", "dock.js": words}.items():
            (extension / name).write_text(text)
        (self.home / "helper").write_text("helper")
        return self.home / "source"

    def put(self, name, words="one"):
        return switch.put(self.source(words), self.home / "helper", name, "abc")


class Installing(Case):
    def test_a_first_one_needs_a_login_and_the_next_does_not(self):
        self.assertTrue(self.put("a"))
        self.assertFalse(self.put("b", "two"))
        self.assertEqual(switch.versions(), ["b", "a"])
        self.assertEqual((switch.place() / "versions/b/dock.js").read_text(), "two")
        self.assertFalse((switch.place() / "versions/b/extension.js").exists())

    def test_an_older_sheen_with_its_files_side_by_side_makes_way(self):
        switch.place().mkdir(parents=True)
        (switch.place() / "dock.js").write_text("old")
        self.assertTrue(self.put("a"))
        self.assertFalse((switch.place() / "dock.js").exists())

    def test_it_does_not_say_that_the_one_before_is_back_when_none_starts(self):
        for name, shown, words in ("new", "old", "is back"), ("newer", "", "No version starts"):
            self.put(name)
            (switch.place() / "running").write_text(json.dumps({"wanted": name, "version": shown, "error": "why"}))
            with mock.patch.object(switch, "names", return_value=[switch.ID]), redirect_stdout(io.StringIO()) as said:
                self.assertEqual(switch.tell(name, False), 1)
            self.assertIn(words, said.getvalue())
            self.assertIn("why", said.getvalue())

    def test_the_one_that_ran_last_is_kept_through_several_that_do_not_start(self):
        self.put("good")
        (switch.place() / "running").write_text(json.dumps({"wanted": "good", "version": "good"}))
        self.put("bad")
        self.put("worse")
        self.assertEqual(switch.versions(), ["worse", "good"])
        self.assertEqual({each.name for each in (switch.place() / "versions").iterdir()}, {"worse", "good"})

    def test_two_installed_in_the_same_second_are_two(self):
        self.put("work")
        self.assertEqual(switch.fresh("work"), "work-2")
        self.put("work-2", "two")
        self.assertEqual(switch.fresh("work"), "work-3")
        with self.assertRaises(FileExistsError):
            self.put("work", "three")
        self.assertEqual((switch.place() / "versions/work/dock.js").read_text(), "one")
        self.assertEqual(switch.versions(), ["work-2", "work"])

    def test_a_new_loader_waits_for_the_next_login_with_the_version_it_belongs_to(self):
        self.put("old")
        (switch.place() / "running").write_text(json.dumps({"wanted": "old", "version": "old"}))
        self.loader = "another loader"
        self.assertTrue(self.put("new", "two"))
        self.assertEqual((switch.place() / "current").read_text().split(), ["old"])
        self.assertEqual((switch.place() / "next").read_text().split(), ["new", "old"])
        self.assertEqual(switch.versions(), ["new", "old"])
        # The loader is the same now, but the desktop still runs the one before.
        self.assertTrue(self.put("newest", "three"))
        self.assertEqual((switch.place() / "current").read_text().split(), ["old"])
        self.assertEqual({each.name for each in (switch.place() / "versions").iterdir()}, {"newest", "old"})

    def test_another_program_of_that_name_is_left_alone(self):
        (self.home / "bin").mkdir()
        (self.home / "bin/sheen").write_text("mine")
        with redirect_stdout(io.StringIO()):
            self.put("a")
        self.assertEqual((self.home / "bin/sheen").read_text(), "mine")


class Updating(Case):
    def setUp(self):
        super().setUp()
        self.author, self.checkout = self.home / "source", self.home / "checkout"
        self.git(self.home, "init", "-q", "-b", "main", str(self.author))
        for part in [*switch.PARTS[1:], "crates/core", "windows"]:
            (self.author / part).parent.mkdir(exist_ok=True)
            (self.author / part).write_text("x")
        self.commit("first")
        self.git(self.home, "clone", "-q", str(self.author), str(self.checkout))
        for name, value in {"ROOT": self.checkout, "build": self.build,
                            "names": lambda key: []}.items():
            patch = mock.patch.object(switch, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def build(self, source, target=None):
        self.assertTrue((source / "windows").exists(), "cargo needs every part of the repository")
        return self.home / "helper"

    def git(self, where, *command):
        subprocess.run(["git", "-C", str(where), "-c", "user.name=t", "-c", "user.email=t@t", *command], check=True, stdout=subprocess.DEVNULL)

    def commit(self, words, file=None):
        self.source(words)
        if file:
            (self.author / file).write_text(words)
        self.git(self.author, "add", "-A")
        self.git(self.author, "commit", "-qm", words)

    def update(self, *more):
        said = io.StringIO()
        with redirect_stdout(said), mock.patch.object(sys, "argv", ["sheen", "update", *more]):
            self.assertEqual(switch.update(), 0)
        return said.getvalue()

    def shown(self):
        return (switch.place() / "versions" / switch.versions()[0] / "dock.js").read_text()

    def test_it_brings_what_is_on_github_and_leaves_the_folder_alone(self):
        self.update()
        self.commit("second")
        (self.checkout / "linux/extension/dock.js").write_text("half done")
        self.assertEqual(json.loads(self.update("--check"))["changes"], ["second"])
        self.assertEqual(self.shown(), "first")
        self.assertIn("second", self.update())
        self.assertEqual(self.shown(), "second")
        self.assertEqual((self.checkout / "linux/extension/dock.js").read_text(), "half done")
        self.assertIn("up to date", self.update())

    def test_a_change_for_windows_alone_is_no_update(self):
        self.update()
        for part in "windows", "crates/core":
            (self.author / part).write_text("new")
        self.git(self.author, "commit", "-qam", "windows")
        self.assertEqual(json.loads(self.update("--check"))["changes"], [])


class Running(Case):
    def run_it(self, *command):
        done = subprocess.run([str(TOOL), "run", *command], cwd=self.home)
        files = list((self.home / "run/sheen/runs").glob("*.json"))
        told = json.loads(files[0].read_text()) if files else None
        for file in files:
            file.unlink()
        return done.returncode, told

    def test_it_tells_the_end_and_remembers_how_long_it_took(self):
        code, told = self.run_it("sh", "-c", "exit 0")
        self.assertEqual((code, told["code"], told["usual"], told["folder"]), (0, 0, None, self.home.name))
        self.assertIsNotNone(self.run_it("sh", "-c", "exit 0")[1]["usual"])

    def test_the_code_of_the_command_is_its_own(self):
        code, told = self.run_it("sh", "-c", "exit 3")
        self.assertEqual((code, told["code"]), (3, 3))
        self.assertEqual(self.run_it("sh", "-c", "kill -9 $$")[0], 137)
        self.assertEqual(self.run_it("/no/such/program"), (127, None))

    def test_titles_leave_out_paths_options_and_values(self):
        for command, title in {"cargo build --release": "cargo build", "/usr/bin/make": "make", "npm run test": "npm run test",
                               "curl https://a.b/c?key=1": "curl", "env TOKEN=abc deploy": "env"}.items():
            self.assertEqual(switch.title(command.split()), title)


if __name__ == "__main__":
    unittest.main()
