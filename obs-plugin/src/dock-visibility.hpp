#pragma once

#include <QAction>
#include <QDockWidget>
#include <QGuiApplication>
#include <QPointer>
#include <QScreen>
#include <QTimer>

// OBS owns the outer QDockWidget and its Docks-menu action. Qt may mark a
// tabified dock visible without selecting its tab when that action is used.
inline void focusReopenedDock(QWidget *content) {
    auto *parent = content->parentWidget();
    while (parent && !qobject_cast<QDockWidget *>(parent)) parent = parent->parentWidget();
    QPointer<QDockWidget> dock = qobject_cast<QDockWidget *>(parent);
    if (!dock) return;

    QObject::connect(dock->toggleViewAction(), &QAction::triggered, content, [dock](bool checked) {
        if (!checked || !dock) return;
        QTimer::singleShot(0, dock, [dock] {
            if (!dock || !dock->isVisible()) return;
            if (dock->isFloating()) {
                bool onScreen = false;
                for (auto *screen : QGuiApplication::screens()) {
                    const auto intersection = screen->availableGeometry().intersected(dock->frameGeometry());
                    if (intersection.width() >= 40 && intersection.height() >= 40) { onScreen = true; break; }
                }
                if (!onScreen) {
                    auto *host = dock->parentWidget();
                    auto *screen = host ? host->window()->screen() : nullptr;
                    if (!screen) screen = QGuiApplication::primaryScreen();
                    if (screen) {
                        const auto available = screen->availableGeometry();
                        dock->resize(qMin(dock->width(), available.width()), qMin(dock->height(), available.height()));
                        auto rect = dock->frameGeometry();
                        rect.moveCenter(available.center());
                        dock->move(rect.topLeft());
                    }
                }
            }
            dock->raise();
        });
    });
}
