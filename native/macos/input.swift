import Carbon
import CoreGraphics
import Foundation

// Physical key positions in the renderer's five keyboard rows.
private let board: [CGKeyCode] = [
    kVK_Escape, kVK_ANSI_1, kVK_ANSI_2, kVK_ANSI_3, kVK_ANSI_4, kVK_ANSI_5, kVK_ANSI_6,
    kVK_ANSI_7, kVK_ANSI_8, kVK_ANSI_9, kVK_ANSI_0, kVK_ANSI_Minus, kVK_ANSI_Equal,
    kVK_Delete, kVK_ForwardDelete,
    kVK_Tab, kVK_ANSI_Q, kVK_ANSI_W, kVK_ANSI_E, kVK_ANSI_R, kVK_ANSI_T, kVK_ANSI_Y,
    kVK_ANSI_U, kVK_ANSI_I, kVK_ANSI_O, kVK_ANSI_P, kVK_ANSI_LeftBracket,
    kVK_ANSI_RightBracket, kVK_ANSI_Backslash, kVK_Home,
    kVK_CapsLock, kVK_ANSI_A, kVK_ANSI_S, kVK_ANSI_D, kVK_ANSI_F, kVK_ANSI_G,
    kVK_ANSI_H, kVK_ANSI_J, kVK_ANSI_K, kVK_ANSI_L, kVK_ANSI_Semicolon,
    kVK_ANSI_Quote, kVK_Return, kVK_End,
    kVK_Shift, kVK_ANSI_Z, kVK_ANSI_X, kVK_ANSI_C, kVK_ANSI_V, kVK_ANSI_B, kVK_ANSI_N,
    kVK_ANSI_M, kVK_ANSI_Comma, kVK_ANSI_Period, kVK_ANSI_Slash, kVK_RightShift,
    kVK_UpArrow, kVK_PageDown,
    kVK_Control, kVK_Command, kVK_Option, kVK_Space, kVK_RightOption, kVK_RightCommand,
    kVK_RightControl, kVK_LeftArrow, kVK_DownArrow, kVK_RightArrow,
].map(CGKeyCode.init)

private let session: CGEventSourceStateID = .combinedSessionState
private let anyInput = CGEventType(rawValue: UInt32.max)! // kCGAnyInputEventType in CoreGraphics
private let capsLockCell = 30
private let keyEvents: [CGEventType] = [.keyDown, .keyUp, .flagsChanged]
private let buttonEvents: [CGEventType] = [.leftMouseDown, .rightMouseDown, .otherMouseDown]
private let mouseButtons: [CGMouseButton] = [.left, .right, .center]

private func count(_ type: CGEventType) -> UInt32 {
    CGEventSource.counterForEventType(session, eventType: type)
}

private func normalize(_ value: Double, saturation: Double) -> Double {
    (min(1, max(-1, value / saturation)) * 10).rounded() / 10
}

private struct Snapshot: Codable, Equatable {
    let keys: [Int]
    let keyPulse: Bool
    let buttons: [Bool]
    let mouse: [Double]
    let scroll: Double
    let activity: Bool
}

private final class InputMonitor {
    private let exactInputAllowed = CGPreflightListenEventAccess()
    private let encoder = JSONEncoder()
    private var inputCount = count(anyInput)
    private var keyCounts: [UInt32]?
    private var capsLock: Bool?
    private var buttonCounts = buttonEvents.map(count)
    private var scrollCount = count(.scrollWheel)
    private var keys: [Int] = []
    private var heldButtons = mouseButtons.map { CGEventSource.buttonState(session, button: $0) }
    private var cursor = CGEvent(source: nil)?.location
    private var last: Snapshot?
    private var pointerTap: CFMachPort?
    private var x = 0.0
    private var y = 0.0
    private var wheel = 0.0
    private var middleClick = false

    func startPointerTap() {
        guard exactInputAllowed else { return }
        let types: [CGEventType] = [.mouseMoved, .leftMouseDragged, .rightMouseDragged,
                                    .otherMouseDragged, .otherMouseDown, .scrollWheel]
        let mask = types.reduce(CGEventMask(0)) { $0 | (1 << $1.rawValue) }
        pointerTap = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap,
                                      options: .listenOnly, eventsOfInterest: mask, callback: { _, type, event, info in
            if let info {
                Unmanaged<InputMonitor>.fromOpaque(info).takeUnretainedValue().recordPointer(type, event)
            }
            return Unmanaged.passUnretained(event)
        }, userInfo: Unmanaged.passUnretained(self).toOpaque())
        if let pointerTap, let runLoopSource = CFMachPortCreateRunLoopSource(nil, pointerTap, 0) {
            CFRunLoopAddSource(CFRunLoopGetMain(), runLoopSource, .commonModes)
        }
    }

    private func recordPointer(_ type: CGEventType, _ event: CGEvent) {
        switch type {
        case .tapDisabledByTimeout:
            if let pointerTap { CGEvent.tapEnable(tap: pointerTap, enable: true) }
        case .tapDisabledByUserInput:
            break
        case .scrollWheel:
            let vertical = event.getDoubleValueField(.scrollWheelEventPointDeltaAxis1)
            let horizontal = event.getDoubleValueField(.scrollWheelEventPointDeltaAxis2)
            wheel += abs(vertical) >= abs(horizontal) ? vertical : horizontal
        case .otherMouseDown:
            middleClick = middleClick || event.getIntegerValueField(.mouseEventButtonNumber) == 2
        default:
            x += event.getDoubleValueField(.mouseEventDeltaX)
            y += event.getDoubleValueField(.mouseEventDeltaY)
        }
    }

    func sample() {
        let nextInputCount = count(anyInput)
        let inputChanged = nextInputCount != inputCount
        inputCount = nextInputCount

        let previousKeys = keys
        var keyChanged = false
        var keyPulse = false
        var capsLockPulse = false
        if IsSecureEventInputEnabled() {
            keyCounts = nil
            capsLock = nil
            keys = []
        } else if inputChanged || keyCounts == nil {
            let nextKeyCounts = keyEvents.map(count)
            let keyDown = keyCounts.map { $0[0] != nextKeyCounts[0] } ?? false
            let modifiersChanged = keyCounts.map { $0[2] != nextKeyCounts[2] } ?? false
            keyChanged = keyCounts.map { $0 != nextKeyCounts } ?? false
            if exactInputAllowed && (keyChanged || keyCounts == nil) {
                let locked = CGEventSource.flagsState(session).contains(.maskAlphaShift)
                capsLockPulse = capsLock.map { $0 != locked } ?? false
                capsLock = locked
                keys = board.indices.filter { $0 != capsLockCell && CGEventSource.keyState(session, key: board[$0]) }
            }
            let newKeyVisible = capsLockPulse || keys.contains { !previousKeys.contains($0) }
            keyPulse = !newKeyVisible && (keyDown || (modifiersChanged && keys == previousKeys))
            keyCounts = nextKeyCounts
        }

        var buttons = heldButtons
        var buttonPressed = false
        if inputChanged {
            let nextButtonCounts = buttonEvents.map(count)
            heldButtons = mouseButtons.map { CGEventSource.buttonState(session, button: $0) }
            buttons = heldButtons
            for index in 0..<2 where buttonCounts[index] != nextButtonCounts[index] {
                buttons[index] = true
            }
            buttonPressed = buttonCounts != nextButtonCounts
            buttonCounts = nextButtonCounts
        }
        buttons[2] = buttons[2] || middleClick

        let nextScrollCount = inputChanged ? count(.scrollWheel) : scrollCount
        let scrollChanged = nextScrollCount != scrollCount
        scrollCount = nextScrollCount
        // shortcut: counter-only scrolling uses a generic nudge, use signed deltas once Input Monitoring is granted.
        let normalizedWheel = (wheel < 0 ? -1.0 : 1.0) * max(0.2, abs(normalize(wheel, saturation: 60)))
        let scroll = wheel == 0 ? (scrollChanged ? 0.35 : 0) : normalizedWheel

        if inputChanged, let point = CGEvent(source: nil)?.location {
            if x == 0, y == 0, let cursor {
                x = point.x - cursor.x
                y = point.y - cursor.y
            }
            cursor = point
        }
        let buttonsChanged = last.map { buttons != $0.buttons } ?? buttons.contains(true)
        let visibleKeys = capsLockPulse ? (keys + [capsLockCell]).sorted() : keys
        let next = Snapshot(keys: visibleKeys, keyPulse: keyPulse, buttons: buttons,
                            mouse: [normalize(x, saturation: 18), normalize(y, saturation: 18)], scroll: scroll,
                            activity: keyChanged || x != 0 || y != 0 || scroll != 0 || buttonPressed || buttonsChanged)
        x = 0
        y = 0
        wheel = 0
        middleClick = false
        guard next != last, var line = try? encoder.encode(next) else { return }
        last = next
        line.append(10)
        FileHandle.standardOutput.write(line)
    }
}

if CommandLine.arguments.contains("--request-permission") {
    exit(CGRequestListenEventAccess() ? EXIT_SUCCESS : EXIT_FAILURE)
}

precondition(board.count == 68 && Set(board).count == board.count && board[capsLockCell] == kVK_CapsLock)
private let monitor = InputMonitor()
monitor.startPointerTap()
monitor.sample()
private let timer = Timer(timeInterval: 1.0 / 100, repeats: true) { _ in monitor.sample() }
timer.tolerance = 0.001
RunLoop.main.add(timer, forMode: .common)
RunLoop.main.run()
