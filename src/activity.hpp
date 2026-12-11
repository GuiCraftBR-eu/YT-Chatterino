#pragma once
#include "chat.hpp"

namespace yc {
struct RecentActivityRow {
    QPointer<Source> source;
    Message event;
    QVector<Message> recipients;
    QStringList recipientNames;
    QString key;
};

QVector<RecentActivityRow> recentActivity(const QList<QPointer<Source>> &selected);
QString activityDescription(const Message &event);
}
