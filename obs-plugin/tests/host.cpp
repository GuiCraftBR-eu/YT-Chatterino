#include <QApplication>
#include <QAction>
#include <QDockWidget>
#include <QFile>
#include <QLabel>
#include <QMainWindow>
#include <QScreen>
#include <QTimer>
#include <windows.h>
#include <iostream>

struct ForeignWindow { DWORD own = 0, child = 0; HWND handle = nullptr; };
static BOOL CALLBACK findForeign(HWND window, LPARAM value) {
    auto *result = reinterpret_cast<ForeignWindow *>(value);
    DWORD pid = 0; GetWindowThreadProcessId(window, &pid);
    if (pid && pid != result->own) { result->child = pid; result->handle = window; return FALSE; }
    return TRUE;
}

static bool onScreen(const QRect &bounds) {
    for (auto *screen : QGuiApplication::screens())
        if (screen->availableGeometry().intersected(bounds).width() >= 40 &&
            screen->availableGeometry().intersected(bounds).height() >= 40) return true;
    return false;
}

int main(int argc, char **argv) {
    QApplication app(argc, argv);
    if (argc != 3) return 2;
    const auto frontendPath = QString::fromLocal8Bit(argv[1]).toStdWString();
    const auto pluginPath = QString::fromLocal8Bit(argv[2]).toStdWString();
    QMainWindow host; host.setWindowTitle("YT-Chatterino OBS fixture"); host.resize(560, 600);
    app.setProperty("fixture-host", QVariant::fromValue(quintptr(&host)));
    HMODULE frontend = LoadLibraryW(frontendPath.c_str());
    HMODULE plugin = frontend ? LoadLibraryW(pluginPath.c_str()) : nullptr;
    if (!plugin) { std::cerr << "Failed to load fixture module: " << GetLastError() << '\n'; return 3; }
    using Load = bool (*)();
    const auto load = reinterpret_cast<Load>(GetProcAddress(plugin, "obs_module_load"));
    if (!load || !load()) { std::cerr << "Failed to register dock\n"; return 4; }
    host.show();
    if (qEnvironmentVariableIntValue("YTCHATTERINO_OBS_FIXTURE_START_HIDDEN") == 1) {
        // Let the sidecar start while OBS restores the dock as hidden, then use
        // the same menu action a user would use after restarting OBS.
        QTimer::singleShot(1500, &host, [&host] {
            auto *outer = host.findChild<QDockWidget *>("yt-chatterino-mixed-chat");
            if (outer && !outer->toggleViewAction()->isChecked()) outer->toggleViewAction()->trigger();
        });
    }
    QTimer timer; int attempts = 0; DWORD childPid = 0;
    QObject::connect(&timer, &QTimer::timeout, &host, [&] {
        auto *dock = host.findChild<QWidget *>("yt-chatterino-obs-dock");
        auto *container = dock ? dock->findChild<QWidget *>("yt-chatterino-foreign-window") : nullptr;
        auto *outer = host.findChild<QDockWidget *>("yt-chatterino-mixed-chat");
        ForeignWindow foreign{GetCurrentProcessId(), 0, nullptr};
        if (container && host.winId())
            EnumChildWindows(reinterpret_cast<HWND>(host.winId()), findForeign, reinterpret_cast<LPARAM>(&foreign));
        if (foreign.handle && outer && outer->isVisible()) {
            childPid = foreign.child;
            host.resize(720, 480); app.processEvents();
            RECT bounds{}; GetClientRect(foreign.handle, &bounds);
            if (bounds.right <= 0 || bounds.bottom <= 0) { std::cerr << "Embedded window has no size\n"; app.exit(6); return; }
            if (!outer || !outer->toggleViewAction()->isChecked()) {
                std::cerr << "Dock is not registered with its menu action\n"; app.exit(8); return;
            }
            timer.stop();
            outer->toggleViewAction()->trigger();
            QTimer::singleShot(300, &host, [&, foreign, outer] {
                if (outer->isVisible() || outer->toggleViewAction()->isChecked()) {
                    std::cerr << "Dock did not hide\n"; app.exit(9); return;
                }
                outer->setFloating(true);
                outer->move(-32000, -32000);
                const auto savedHiddenLayout = host.saveState();
                outer->setFloating(false);
                if (!host.restoreState(savedHiddenLayout)) {
                    std::cerr << "Could not restore hidden dock layout\n"; app.exit(10); return;
                }
                outer->toggleViewAction()->trigger();
                QTimer::singleShot(700, &host, [&, foreign, outer] {
                    if (!outer->isVisible() || !outer->toggleViewAction()->isChecked() ||
                        !onScreen(outer->frameGeometry())) {
                        std::cerr << "Re-enabled dock is missing or off-screen\n"; app.exit(11); return;
                    }
                    if (!IsWindow(foreign.handle) || !IsWindowVisible(foreign.handle)) {
                        std::cerr << "Embedded chat did not become visible again\n"; app.exit(12); return;
                    }
                    outer->setFloating(false);
                    auto *other = new QDockWidget("Another dock", &host);
                    other->setObjectName("other-dock");
                    other->setWidget(new QLabel("Another dock", other));
                    host.addDockWidget(Qt::RightDockWidgetArea, other);
                    host.tabifyDockWidget(outer, other);
                    other->show(); other->raise();
                    outer->toggleViewAction()->trigger();
                    outer->toggleViewAction()->trigger();
                    QTimer::singleShot(700, &host, [&, foreign, outer] {
                        if (!outer->isVisible() || outer->visibleRegion().isEmpty() || !IsWindowVisible(foreign.handle)) {
                            std::cerr << "Re-enabled tabbed dock remained hidden behind another dock\n"; app.exit(13); return;
                        }
                        std::cout << "PASS dock registration, resizing, hidden layout restoration, and tabbed menu re-enable\n";
                        if (qEnvironmentVariableIsSet("YTCHATTERINO_OBS_FIXTURE_IMAGE") && QGuiApplication::primaryScreen())
                            QGuiApplication::primaryScreen()->grabWindow(WId(foreign.handle)).save(qEnvironmentVariable("YTCHATTERINO_OBS_FIXTURE_IMAGE"));
                        app.exit(0);
                    });
                });
            });
        } else if (++attempts > 300) {
            std::cerr << "Timed out waiting for the dock; container=" << bool(container) << '\n';
            if (dock) for (auto *label : dock->findChildren<QLabel *>())
                std::cerr << "Dock status: " << label->text().toStdString() << '\n';
            if (qEnvironmentVariableIsSet("YTCHATTERINO_OBS_FIXTURE_IMAGE"))
                host.grab().save(qEnvironmentVariable("YTCHATTERINO_OBS_FIXTURE_IMAGE"));
            app.exit(5);
        }
    });
    timer.start(100);
    const int result = app.exec();
    using Unload = void (*)();
    const auto unload = reinterpret_cast<Unload>(GetProcAddress(plugin, "obs_module_unload"));
    if (unload) unload();
    if (childPid) {
        HANDLE child = OpenProcess(SYNCHRONIZE, FALSE, childPid);
        if (child) {
            const DWORD waited = WaitForSingleObject(child, 3000); CloseHandle(child);
            if (waited != WAIT_OBJECT_0) { std::cerr << "Child process did not stop\n"; return 7; }
        }
    }
    // The host and its Qt dock widgets are destroyed on return. Keep their
    // modules loaded until then so Qt cannot dispatch into an unloaded DLL.
    return result;
}
