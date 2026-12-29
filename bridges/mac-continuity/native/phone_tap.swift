import CoreAudio
import Foundation

// SwarVahak Mac Continuity Helper: `phone-tap`
// Captures output audio directly from /System/Applications/Phone.app (or FaceTime)
// via macOS CoreAudio Process Tap (macOS 14.2+), eliminating the need for a 2nd virtual driver!
//
// Usage:
//   phone-tap --list
//   phone-tap --bundle com.apple.mobilephone --bundle com.apple.FaceTime
// Outputs raw mono 16-bit little-endian PCM @ 16kHz to stdout.

enum TapError: Error, CustomStringConvertible {
    case message(String)
    var description: String {
        switch self { case .message(let s): return s }
    }
}

struct AudioProcessInfo: Codable {
    let objectID: UInt32
    let pid: Int32
    let bundleID: String
    let isRunningOutput: Bool
}

func getProcessObjectIDs() throws -> [AudioObjectID] {
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioHardwarePropertyProcessObjectList,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    var size: UInt32 = 0
    var err = AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size)
    guard err == noErr else { throw TapError.message("Process list size failed: \(err)") }
    let count = Int(size) / MemoryLayout<AudioObjectID>.size
    var ids = [AudioObjectID](repeating: 0, count: count)
    err = AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids)
    guard err == noErr else { throw TapError.message("Process list read failed: \(err)") }
    return ids
}

func getStringProperty(_ obj: AudioObjectID, selector: AudioObjectPropertySelector) -> String {
    var addr = AudioObjectPropertyAddress(
        mSelector: selector,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    var cfStr: Unmanaged<CFString>?
    var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    let err = AudioObjectGetPropertyData(obj, &addr, 0, nil, &size, &cfStr)
    guard err == noErr, let str = cfStr?.takeRetainedValue() else { return "" }
    return str as String
}

func getPID(_ obj: AudioObjectID) -> Int32 {
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioProcessPropertyPID,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    var pid: pid_t = 0
    var size = UInt32(MemoryLayout<pid_t>.size)
    let err = AudioObjectGetPropertyData(obj, &addr, 0, nil, &size, &pid)
    return err == noErr ? pid : 0
}

func getIsRunningOutput(_ obj: AudioObjectID) -> Bool {
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioProcessPropertyIsRunningOutput,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    var val: UInt32 = 0
    var size = UInt32(MemoryLayout<UInt32>.size)
    let err = AudioObjectGetPropertyData(obj, &addr, 0, nil, &size, &val)
    return err == noErr && val != 0
}

func listProcesses() throws -> [AudioProcessInfo] {
    try getProcessObjectIDs().map { obj in
        AudioProcessInfo(
            objectID: obj,
            pid: getPID(obj),
            bundleID: getStringProperty(obj, selector: kAudioProcessPropertyBundleID),
            isRunningOutput: getIsRunningOutput(obj)
        )
    }
}

func getTapUID(_ tapID: AudioObjectID) throws -> String {
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioTapPropertyUID,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    var cfStr: Unmanaged<CFString>?
    var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    let err = AudioObjectGetPropertyData(tapID, &addr, 0, nil, &size, &cfStr)
    guard err == noErr, let uid = cfStr?.takeRetainedValue() else {
        throw TapError.message("Tap UID read failed: \(err)")
    }
    return uid as String
}

func getTapFormat(_ tapID: AudioObjectID) throws -> AudioStreamBasicDescription {
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioTapPropertyFormat,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    var asbd = AudioStreamBasicDescription()
    var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
    let err = AudioObjectGetPropertyData(tapID, &addr, 0, nil, &size, &asbd)
    guard err == noErr else { throw TapError.message("Tap format read failed: \(err)") }
    return asbd
}

func runTap(bundleIDs: [String]) throws {
    let procs = try listProcesses()
    let lowerTargets = bundleIDs.map { $0.lowercased() }
    let matched = procs.filter { p in
        let b = p.bundleID.lowercased()
        return lowerTargets.contains(where: { b.contains($0) })
    }
    guard !matched.isEmpty else {
        throw TapError.message(
            "No running audio process matched \(bundleIDs). Open Phone.app / start a call first, or run `phone-tap --list`."
        )
    }

    let objIDs = matched.map { AudioObjectID($0.objectID) }
    let tapDesc = CATapDescription(monoMixdownOfProcesses: objIDs)
    tapDesc.muteBehavior = .unmuted
    tapDesc.isPrivate = true
    tapDesc.name = "SwarVahakPhoneTap"

    var tapID: AudioObjectID = kAudioObjectUnknown
    var err = AudioHardwareCreateProcessTap(tapDesc, &tapID)
    guard err == noErr else {
        throw TapError.message(
            "AudioHardwareCreateProcessTap failed (\(err)). Grant Screen & System Audio Recording permission to Terminal/SwarVahak in System Settings."
        )
    }
    defer { _ = AudioHardwareDestroyProcessTap(tapID) }

    let tapUID = try getTapUID(tapID)
    let tapFormat = try getTapFormat(tapID)
    let srcRate = tapFormat.mSampleRate > 0 ? tapFormat.mSampleRate : 48000.0
    let dstRate = 16000.0
    let ratio = srcRate / dstRate

    let aggDesc: [String: Any] = [
        kAudioAggregateDeviceNameKey: "SwarVahak-PhoneTap-Aggregate",
        kAudioAggregateDeviceUIDKey: "com.ankit.swarvahak.phonetap.\(UUID().uuidString)",
        kAudioAggregateDeviceIsPrivateKey: true,
        kAudioAggregateDeviceIsStackedKey: false,
        kAudioAggregateDeviceTapAutoStartKey: true,
        kAudioAggregateDeviceTapListKey: [
            [
                kAudioSubTapUIDKey: tapUID,
                kAudioSubTapDriftCompensationKey: true
            ]
        ]
    ]

    var aggID: AudioObjectID = kAudioObjectUnknown
    err = AudioHardwareCreateAggregateDevice(aggDesc as CFDictionary, &aggID)
    guard err == noErr else { throw TapError.message("CreateAggregateDevice failed: \(err)") }
    defer { _ = AudioHardwareDestroyAggregateDevice(aggID) }

    var phase: Double = 0.0
    var procID: AudioDeviceIOProcID?
    let outHandle = FileHandle.standardOutput

    err = AudioDeviceCreateIOProcIDWithBlock(&procID, aggID, DispatchQueue(label: "swarvahak.tap.io")) {
        _, inInputData, _, _, _ in
        let abl = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inInputData))
        guard let buf = abl.first, let raw = buf.mData else { return }
        let floatCount = Int(buf.mDataByteSize) / MemoryLayout<Float>.size
        guard floatCount > 0 else { return }
        let samples = raw.bindMemory(to: Float.self, capacity: floatCount)

        var outPCM = [Int16]()
        outPCM.reserveCapacity(Int(Double(floatCount) / ratio) + 2)
        var pos = phase
        while Int(pos) < floatCount {
            let s = max(-1.0, min(1.0, samples[Int(pos)]))
            outPCM.append(Int16(s * 32767.0))
            pos += ratio
        }
        phase = pos - Double(floatCount)
        if !outPCM.isEmpty {
            outPCM.withUnsafeBytes { bytes in
                if let base = bytes.baseAddress {
                    let data = Data(bytes: base, count: bytes.count)
                    try? outHandle.write(contentsOf: data)
                }
            }
        }
    }
    guard err == noErr, let activeProcID = procID else {
        throw TapError.message("AudioDeviceCreateIOProcIDWithBlock failed: \(err)")
    }

    err = AudioDeviceStart(aggID, activeProcID)
    guard err == noErr else { throw TapError.message("AudioDeviceStart failed: \(err)") }
    fputs("[phone-tap] Streaming \(matched.map(\.bundleID).joined(separator: ", ")) @ 16kHz PCM16 mono -> stdout\n", stderr)

    signal(SIGTERM) { _ in exit(0) }
    signal(SIGINT) { _ in exit(0) }
    dispatchMain()
}

// CLI Entrypoint
let args = Array(CommandLine.arguments.dropFirst())
do {
    if args.contains("--list") {
        let list = try listProcesses()
        let enc = JSONEncoder()
        enc.outputFormatting = [.prettyPrinted]
        let data = try enc.encode(list)
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data("\n".utf8))
        exit(0)
    }

    var bundles: [String] = []
    var i = 0
    while i < args.count {
        if args[i] == "--bundle", i + 1 < args.count {
            bundles.append(args[i + 1])
            i += 2
        } else {
            i += 1
        }
    }
    if bundles.isEmpty {
        bundles = ["com.apple.mobilephone", "com.apple.FaceTime", "TelephonyUtilities"]
    }
    try runTap(bundleIDs: bundles)
} catch {
    fputs("[phone-tap] ERROR: \(error)\n", stderr)
    exit(1)
}
