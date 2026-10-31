import AppKit
import Foundation

guard CommandLine.arguments.count == 2,
      let data = try? Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])),
      let image = NSBitmapImageRep(data: data) else {
    FileHandle.standardError.write(Data("Could not decode benchmark image\n".utf8))
    exit(1)
}

var lowest = 1.0
var highest = 0.0
var samples = 0
for row in stride(from: 0, to: image.pixelsHigh, by: max(1, image.pixelsHigh / 32)) {
    for column in stride(from: 0, to: image.pixelsWide, by: max(1, image.pixelsWide / 32)) {
        guard let color = image.colorAt(x: column, y: row)?.usingColorSpace(.deviceRGB) else { continue }
        let luminance = 0.2126 * color.redComponent + 0.7152 * color.greenComponent + 0.0722 * color.blueComponent
        lowest = min(lowest, luminance)
        highest = max(highest, luminance)
        samples += 1
    }
}
guard samples > 0, highest - lowest > 0.02 else {
    FileHandle.standardError.write(Data("Benchmark image is blank or nearly uniform\n".utf8))
    exit(1)
}
let result: [String: Any] = ["width": image.pixelsWide, "height": image.pixelsHigh, "luminanceRange": highest - lowest, "samples": samples]
let encoded = try JSONSerialization.data(withJSONObject: result, options: [.sortedKeys])
print(String(decoding: encoded, as: UTF8.self))