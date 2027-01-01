// An invented export in the format of Clue, made with the Info-ZIP tool:
//   zip -X -e -P lune-test-1 a.zip export/other.json export/measurements.json
// Three periods of 5 days from 2026-01-05, every 28 days, each followed by one day of spotting.
export const INFO_ZIP_PASSWORD = 'lune-test-1';
export const INFO_ZIP_SPANS = [['2026-01-05', '2026-01-09'], ['2026-02-02', '2026-02-06'], ['2026-03-02', '2026-03-06']];
export const INFO_ZIP = new Uint8Array(Buffer.from(`
UEsDBAoACQAAAI9SdFwpu0wNDgAAAAIAAAARAAAAZXhwb3J0L290aGVyLmpzb25qnren1ddKjKJQSuKIIVBLBwgpu0wNDgAAAAIA
AABQSwMEFAAJAAgAj1J0XFKbr6i0AAAAFgUAABgAAABleHBvcnQvbWVhc3VyZW1lbnRzLmpzb27qMhRkU643v3Ne5BaryGxIPbjj
oynor3+XbFSy5EG00rGn+XP8l930+sx+eJgh5ndOCWmprHiRguq0NDna6lhhoBy8tRz9oZbivzbSDYgzZCZpZR3nBgvXE6RboCwa
FnbVAzmmd2ifkiID6B3mnV+Z7psPZwkcQ7ktMZLPkqGTd7J37/P2y81Kri+xyjoySZxRPrNv7n32UVkNPSWlGnF6qa09E6cYr7rJ
bFZL3FXtmXXxkedQSwcIUpuvqLQAAAAWBQAAUEsBAh4DCgAJAAAAj1J0XCm7TA0OAAAAAgAAABEAAAAAAAAAAQAAAKSBAAAAAGV4
cG9ydC9vdGhlci5qc29uUEsBAh4DFAAJAAgAj1J0XFKbr6i0AAAAFgUAABgAAAAAAAAAAQAAAKSBTQAAAGV4cG9ydC9tZWFzdXJl
bWVudHMuanNvblBLBQYAAAAAAgACAIUAAABHAQAAAAA=`, 'base64'));
