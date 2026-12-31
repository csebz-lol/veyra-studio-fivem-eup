# Veyra Studio

Design GTA V Legacy multiplayer clothing on Windows. Pick a garment from your local installation, add artwork, and see the result on the 3D model while you edit the texture.

## Build and run

Use Windows x64 with the .NET 10 SDK, Microsoft Edge WebView2 Runtime, and a local copy of GTA V Legacy. From the repository root, run

```powershell
dotnet run --project App/Veyra.csproj
```

If prompted, choose the GTA V Legacy directory containing `GTA5.exe` and `x64v.rpf`. The repository contains no game files.

## Edit a garment

1. Choose a garment and texture variant. Add a logo or text.
2. Press **V** and drag the artwork on the texture or model. Ctrl-click to select multiple layers, or Shift-click a range in the layer list.
3. Use **Mask** to hide or reveal details. Save a snapshot to compare variations.
4. Save an editable `.veyra` project. Export a PNG, YTD, or FiveM resource. **New clothing item** adds the design without replacing anything. **Replace GTA clothing** swaps one texture slot. Choose your server's `resources` folder to see which slots other packs already use.

See the [studio guide](App/ui/Guide.txt) for shortcuts and the [design notes](Design-research.md) for the roadmap.

## Package for Windows

```powershell
dotnet publish App/Veyra.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o Release/Veyra
```

Keep the `ui` folder next to `Veyra.exe`, including the third-party notices. To run the editor smoke test on a machine with GTA V Legacy, run `.\Release\Veyra\Veyra.exe --test` and check `%LOCALAPPDATA%\Veyra EUP Studio\test.log` for the final `PAINT OK` line.
