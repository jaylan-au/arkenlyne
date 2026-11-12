# Design Files

Pattern CAD design files are JSON documents. **Save File (JSON)** saves an editable design file;
PDF and SVG downloads are exports for printing or sharing and cannot be loaded as editable designs.

## Save and Load

Open the menu in the top navigation and choose **Save File (JSON)** to save the current design. The
download uses the design name as its filename, with characters unsuitable for filenames replaced
by hyphens. The save shortcut is **Cmd+S** on macOS and **Ctrl+S** on other platforms.

Choose **Load File (JSON)** in the menu to load a design. In the dialog, select a `.json` file or
drop it into the drop zone. Loading replaces the design currently open in the app. If the file
cannot be parsed or restored, the app reports an error and keeps the active design.
