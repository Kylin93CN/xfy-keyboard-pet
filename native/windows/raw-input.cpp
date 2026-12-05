// MSVC Native Tools: cl /std:c++17 /O2 /EHsc raw-input.cpp user32.lib /Fe:raw-input.exe
#define NOMINMAX
#include <windows.h>

#include <algorithm>
#include <array>
#include <bitset>
#include <cstdio>

namespace {

// Set 1 scan codes in the same five physical rows as the renderer.
constexpr std::array<USHORT, 68> board{
    0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x0E, 0xE053,
    0x0F, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1A, 0x1B, 0x2B, 0xE047,
    0x3A, 0x1E, 0x1F, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x1C, 0xE04F,
    0x2A, 0x2C, 0x2D, 0x2E, 0x2F, 0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0xE048, 0xE051,
    0x1D, 0xE05B, 0x38, 0x39, 0xE038, 0xE05C, 0xE01D, 0xE04B, 0xE050, 0xE04D,
};

constexpr std::size_t boardIndex(USHORT code) {
    for (std::size_t index = 0; index < board.size(); ++index) {
        if (board[index] == code) return index;
    }
    return board.size();
}

static_assert(boardIndex(0xE053) == 14 && boardIndex(0x1E) == 31 &&
              boardIndex(0xE038) == 62 && boardIndex(0xE04D) == 67);

constexpr UINT_PTR flushTimer = 1;
std::bitset<board.size()> held;
std::array<bool, 3> buttons{};
double dx = 0;
double dy = 0;
int wheel = 0;
POINT previousAbsolute{};
bool hasAbsolute = false;
bool keyPulse = false;
bool activity = false;
bool dirty = false;
bool pendingNeutral = false;

const char* jsonBool(bool value) { return value ? "true" : "false"; }

void publish() {
    std::fputs("{\"keys\":[", stdout);
    const char* separator = "";
    for (std::size_t index = 0; index < held.size(); ++index) {
        if (held.test(index)) {
            std::printf("%s%zu", separator, index);
            separator = ",";
        }
    }
    std::printf("],\"keyPulse\":%s,\"buttons\":[%s,%s,%s],\"mouse\":[%.1f,%.1f],"
                "\"scroll\":%.1f,\"activity\":%s}\n",
                jsonBool(keyPulse), jsonBool(buttons[0]), jsonBool(buttons[1]), jsonBool(buttons[2]),
                std::clamp(dx / 24.0, -1.0, 1.0), std::clamp(dy / 24.0, -1.0, 1.0),
                std::clamp(wheel / (2.0 * WHEEL_DELTA), -1.0, 1.0), jsonBool(activity));
    if (std::fflush(stdout) == EOF) PostQuitMessage(0);
    pendingNeutral = activity;
    dx = dy = wheel = 0;
    keyPulse = activity = dirty = false;
}

void handleKeyboard(const RAWKEYBOARD& key) {
    if (key.MakeCode == KEYBOARD_OVERRUN_MAKE_CODE || key.VKey >= 255) return;
    const USHORT prefix = key.Flags & RI_KEY_E0 ? 0xE000 : (key.Flags & RI_KEY_E1 ? 0xE100 : 0);
    const auto index = boardIndex(prefix | (key.MakeCode & 0x7F));
    const bool down = !(key.Flags & RI_KEY_BREAK);
    if (down && (index == held.size() || !held.test(index))) keyPulse = true;
    if (index != held.size()) held.set(index, down);
    activity = dirty = true;
}

void handleMouse(const RAWMOUSE& mouse) {
    const USHORT flags = mouse.usButtonFlags;
    constexpr std::array<USHORT, 3> down{
        RI_MOUSE_LEFT_BUTTON_DOWN, RI_MOUSE_RIGHT_BUTTON_DOWN, RI_MOUSE_MIDDLE_BUTTON_DOWN,
    };
    constexpr std::array<USHORT, 3> up{
        RI_MOUSE_LEFT_BUTTON_UP, RI_MOUSE_RIGHT_BUTTON_UP, RI_MOUSE_MIDDLE_BUTTON_UP,
    };
    for (std::size_t index = 0; index < buttons.size(); ++index) {
        if (flags & down[index]) buttons[index] = true;
        if (flags & up[index]) buttons[index] = false;
    }
    if (flags & (RI_MOUSE_WHEEL | RI_MOUSE_HWHEEL)) wheel += static_cast<SHORT>(mouse.usButtonData);

    if (mouse.usFlags & MOUSE_MOVE_ABSOLUTE) {
        POINT cursor{};
        if (GetCursorPos(&cursor)) {
            if (hasAbsolute) {
                dx += cursor.x - previousAbsolute.x;
                dy += cursor.y - previousAbsolute.y;
            }
            previousAbsolute = cursor;
            hasAbsolute = true;
        }
    } else {
        hasAbsolute = false;
        dx += mouse.lLastX;
        dy += mouse.lLastY;
    }
    if (flags || dx || dy) activity = dirty = true;
}

LRESULT CALLBACK inputWindow(HWND window, UINT message, WPARAM wParam, LPARAM lParam) {
    switch (message) {
    case WM_INPUT: {
        RAWINPUT input{};
        UINT size = sizeof(input);
        const auto read = GetRawInputData(reinterpret_cast<HRAWINPUT>(lParam), RID_INPUT,
                                          &input, &size, sizeof(RAWINPUTHEADER));
        if (read != UINT(-1) && read >= sizeof(RAWINPUTHEADER)) {
            if (input.header.dwType == RIM_TYPEKEYBOARD) handleKeyboard(input.data.keyboard);
            if (input.header.dwType == RIM_TYPEMOUSE) handleMouse(input.data.mouse);
        }
        break;
    }
    case WM_INPUT_DEVICE_CHANGE:
        if (wParam == GIDC_REMOVAL) {
            // shortcut: removal clears held state, track devices separately if simultaneous keyboards are needed.
            held.reset();
            buttons.fill(false);
            dx = dy = wheel = 0;
            hasAbsolute = keyPulse = activity = false;
            dirty = true;
        }
        return 0;
    case WM_TIMER:
        if (wParam == flushTimer && (dirty || pendingNeutral)) publish();
        return 0;
    case WM_DESTROY:
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(window, message, wParam, lParam);
}

} // namespace

int main() {
    const auto instance = GetModuleHandleW(nullptr);
    WNDCLASSW windowClass{};
    windowClass.lpfnWndProc = inputWindow;
    windowClass.hInstance = instance;
    windowClass.lpszClassName = L"DesktopPetRawInput";
    if (!RegisterClassW(&windowClass)) return 1;

    const auto window = CreateWindowExW(0, windowClass.lpszClassName, L"", 0, 0, 0, 0, 0,
                                        HWND_MESSAGE, nullptr, instance, nullptr);
    if (!window) return 1;
    const RAWINPUTDEVICE devices[]{
        {0x01, 0x02, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, window},
        {0x01, 0x06, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, window},
    };
    if (!RegisterRawInputDevices(devices, 2, sizeof(RAWINPUTDEVICE)) ||
        !SetTimer(window, flushTimer, 16, nullptr)) {
        std::fputs("Desktop pet could not register Windows Raw Input.\n", stderr);
        return 1;
    }

    publish();
    MSG message{};
    int status;
    while ((status = GetMessageW(&message, nullptr, 0, 0)) > 0) DispatchMessageW(&message);
    return status == -1 ? 1 : 0;
}
