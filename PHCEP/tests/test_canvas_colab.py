import base64
import copy
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from PIL import Image


NOTEBOOK = Path(__file__).resolve().parents[1] / "screenshot-drop" / "Canvas-Colab.ipynb"


class CanvasColabTests(unittest.TestCase):
    def test_notebook_round_trip_preserves_images_and_original_and_exports_new_files(self):
        image = Image.new("RGB", (16, 16), "blue")
        image_file = io.BytesIO()
        image.save(image_file, format="PNG")
        image_bytes = image_file.getvalue()
        source = {
            "format": "phcep-canvas", "version": 1, "width": 2400, "height": 1800,
            "nodes": [
                {"id": "image", "kind": "image", "name": "Blue", "x": 40, "y": 40,
                 "w": 320, "h": 230, "mimeType": "image/png",
                 "base64": base64.b64encode(image_bytes).decode("ascii")},
                {"id": "selected", "kind": "text", "name": "Selected", "x": 400, "y": 40,
                 "w": 320, "h": 230, "text": "'exact\n=literal", "textFormat": "txt"},
                {"id": "excluded", "kind": "text", "name": "Excluded", "x": 800, "y": 40,
                 "w": 320, "h": 230, "text": "EXCLUDED FROM PROMPT", "textFormat": "doc"},
            ],
            "strokes": [{"color": "#ff0000", "width": 4, "points": [[10, 20], [80, 60]]}],
        }
        downloads = []
        google = types.ModuleType("google")
        colab = types.ModuleType("google.colab")
        colab.files = types.SimpleNamespace(
            upload=lambda: {"input.phcep-canvas.json": json.dumps(source).encode("utf-8")},
            download=downloads.append,
        )
        cells = json.loads(NOTEBOOK.read_text(encoding="utf-8"))["cells"]
        code = ["".join(cell["source"]) for cell in cells if cell["cell_type"] == "code"]
        for index, cell in enumerate(code):
            compile(cell, f"colab-cell-{index}", "exec")
        code[2] = code[2].replace("SELECTED_IDS = []", "SELECTED_IDS = ['selected']")
        code[2] = code[2].replace("TEXT_REPLACEMENTS = {}", "TEXT_REPLACEMENTS = {'selected': 'Reviewed text'}")
        state = {"display": lambda value: None}
        original_cwd = Path.cwd()
        with tempfile.TemporaryDirectory(prefix="canvas-colab-test-") as directory:
            try:
                os.chdir(directory)
                with patch.dict(sys.modules, {"google": google, "google.colab": colab}), patch("builtins.print"):
                    for cell in code:
                        exec(cell, state)
                self.assertEqual(state["original"], source)
                self.assertEqual(state["canvas"]["version"], 2, "v1 uploads are upgraded to v2")
                self.assertEqual(state["canvas"]["nodes"][1]["text"], "Reviewed text")
                self.assertEqual(state["canvas"]["nodes"][0]["base64"], source["nodes"][0]["base64"])
                self.assertEqual(state["canvas"]["strokes"], source["strokes"])
                self.assertNotIn("EXCLUDED FROM PROMPT", state["prompt"])
                self.assertEqual(len(downloads), 2)
                output = json.loads(Path(downloads[0]).read_text(encoding="utf-8"))
                self.assertEqual(output, state["canvas"])
                with ZipFile(downloads[1]) as archive:
                    self.assertEqual(archive.read("material-1.png"), image_bytes)
                    self.assertEqual(archive.read("material-3.txt").decode("utf-8"), "EXCLUDED FROM PROMPT")
                rendered = state["render_canvas"](state["canvas"])
                self.assertEqual(rendered.size, (2400, 1800))
                self.assertEqual(rendered.getpixel((200, 150)), (0, 0, 255))
                self.assertEqual(rendered.getpixel((10, 20)), (255, 0, 0))

                half = Image.new("RGB", (20, 10), "red")
                half.paste(Image.new("RGB", (10, 10), "green"), (10, 0))
                half_file = io.BytesIO()
                half.save(half_file, format="PNG")
                v2 = {
                    "format": "phcep-canvas", "version": 2, "width": 700, "height": 400,
                    "nodes": [
                        {"id": "crop", "kind": "image", "name": "Crop", "x": 24, "y": 24, "w": 100, "h": 100,
                         "mimeType": "image/png", "base64": base64.b64encode(half_file.getvalue()).decode("ascii"),
                         "crop": {"x": 0.5, "y": 0, "w": 0.5, "h": 1}},
                        {"id": "note", "kind": "rich", "x": 140, "y": 24, "w": 200, "h": 120, "fill": "#fff475", "blocks": [
                            {"align": "left", "list": "check", "checked": True,
                             "runs": [{"text": "Done", "b": True, "link": "https://example.test/a"}]}]},
                        {"id": "box", "kind": "shape", "shape": "rect", "x": 360, "y": 24, "w": 100, "h": 80,
                         "stroke": "#000000", "fill": "#0000ff", "lineWidth": 2},
                        {"id": "arrow", "kind": "shape", "shape": "arrow", "x": 480, "y": 24, "w": 100, "h": 1,
                         "stroke": "#174ea6", "lineWidth": 3, "reverse": True},
                        {"id": "grid", "kind": "table", "x": 24, "y": 200, "w": 300, "h": 80,
                         "rows": [["A", "B"], ["=1+1", "'x"]], "fontSize": 14, "header": True},
                    ],
                    "strokes": [],
                }
                normalized = state["validate_canvas"](v2)
                self.assertEqual(normalized["nodes"][3]["flip"], False)
                self.assertEqual(state["node_text"](normalized["nodes"][1]), "[x] Done (https://example.test/a)")
                self.assertEqual(state["node_text"](normalized["nodes"][4]), "A\tB\n=1+1\t'x")
                image2 = state["render_canvas"](v2)
                self.assertEqual(image2.size, (700, 400))
                self.assertEqual(image2.getpixel((74, 74)), (0, 128, 0), "crop keeps only the right half")
                self.assertEqual(image2.getpixel((330, 130)), (255, 244, 117), "sticky-note fill")
                self.assertEqual(image2.getpixel((410, 64)), (0, 0, 255), "shape fill")
                self.assertEqual(image2.getpixel((150, 270)), (255, 255, 255), "table body cell")
                for change in [
                    lambda value: value.update(version=3),
                    lambda value: value.update(width=7000),
                    lambda value: value["nodes"][0].update(x=-1),
                    lambda value: value["nodes"][0].update(base64="bad"),
                    lambda value: value["nodes"][1]["blocks"][0]["runs"][0].update(link="javascript:alert(1)"),
                    lambda value: value["nodes"][1]["blocks"][0]["runs"][0].update(font="Evil Font"),
                    lambda value: value["nodes"][2].update(shape="star"),
                    lambda value: value["nodes"][4]["rows"].append(["only one"]),
                    lambda value: value.update(strokes=[{"color": "#ff0000", "width": 4, "points": [[701, 1]]}]),
                ]:
                    invalid = copy.deepcopy(v2)
                    change(invalid)
                    with self.assertRaises(ValueError):
                        state["validate_canvas"](invalid)
                legacy = copy.deepcopy(source)
                legacy["width"] = 1000
                with self.assertRaises(ValueError):
                    state["validate_canvas"](legacy)
            finally:
                os.chdir(original_cwd)


if __name__ == "__main__":
    unittest.main()
