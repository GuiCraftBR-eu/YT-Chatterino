#include "native_tests.hpp"
#include "vod.hpp"

void NativeTests::browserVodReplacement() {
    app->net.transport = [](QUrl, QByteArray, QByteArray body, QMap<QByteArray,QByteArray>, BytesCallback done) {
        const auto query = QJsonDocument::fromJson(body).object();
        if (query["operationName"] != "VideoCommentsByOffsetOrCursor") { done({}, "Unavailable in fixture"); return; }
        const int offset = query["variables"].toObject()["contentOffsetSeconds"].toInt() + 1;
        const QJsonObject comment{{"id", QString::number(offset)}, {"contentOffsetSeconds", offset},
            {"commenter", QJsonObject{{"id", "123"}, {"login", "viewer"}, {"displayName", "Viewer"}}},
            {"message", QJsonObject{{"fragments", QJsonArray{QJsonObject{{"text", QString("at %1").arg(offset)}}}}}}};
        const QJsonObject comments{{"edges", QJsonArray{QJsonObject{{"node", comment}}}},
            {"pageInfo", QJsonObject{{"hasNextPage", false}}}};
        done(QJsonDocument(QJsonObject{{"data", QJsonObject{{"video", QJsonObject{{"comments", comments}}}}}}).toJson(), {});
    };
    app->startVodBridge(0);
    auto *bridge = app->vodBridge;
    QVERIFY(bridge && bridge->server.isListening());
    const auto code = bridge->browserChatPairingCode();
    QNetworkRequest network(QUrl(QString("ws://127.0.0.1:%1").arg(bridge->server.serverPort())));
    network.setRawHeader("Origin", "chrome-extension://abcdefghijklmnopabcdefghijklmnop");
    QWebSocket socket;
    QSignalSpy messages(&socket, &QWebSocket::textMessageReceived);
    socket.open(network);
    QTRY_COMPARE(socket.state(), QAbstractSocket::ConnectedState);
    const auto client = QUuid::createUuid().toString(QUuid::WithoutBraces);
    socket.sendTextMessage(QString::fromUtf8(QJsonDocument(QJsonObject{{"type", "hello"}, {"client", client}}).toJson(QJsonDocument::Compact)));
    QTRY_VERIFY(!messages.isEmpty());
    QVERIFY(QJsonDocument::fromJson(messages.takeFirst()[0].toString().toUtf8()).object()["browserReplay"].toBool());

    const QString url("https://www.twitch.tv/videos/12345");
    const auto firstSession = QUuid::createUuid().toString(QUuid::WithoutBraces);
    const auto secondSession = QUuid::createUuid().toString(QUuid::WithoutBraces);
    const auto playback = [&](int tab, int seconds, bool seek) {
        bridge->processState(client, {{"tab", tab}, {"url", url}, {"seconds", seconds}, {"paused", true}, {"seek", seek}});
    };
    int sequence = 0;
    const auto rpc = [&](int tab, const QString &session, const QString &action, const QString &path = {},
                         const QString &method = "GET") -> QJsonObject {
        messages.clear();
        const QJsonObject request{{"type","browser-chat"}, {"op",action}, {"tab",tab}, {"session",session},
            {"request",++sequence}, {"code",code}, {"url",url}, {"replay",true}, {"path",path}, {"method",method}};
        socket.sendTextMessage(QString::fromUtf8(QJsonDocument(request).toJson(QJsonDocument::Compact)));
        QElapsedTimer wait;
        wait.start();
        while (wait.elapsed() < 3000) {
            while (!messages.isEmpty()) {
                const auto reply = QJsonDocument::fromJson(messages.takeFirst()[0].toString().toUtf8()).object();
                if (reply["request"].toInt(-1) == sequence) return reply;
            }
            if (!messages.wait(qMax(1, 3000 - int(wait.elapsed())))) break;
        }
        return {};
    };
    QCOMPARE(rpc(9, firstSession, "open")["status"].toInt(), 403);
    playback(1, 12, true);
    playback(2, 40, true);
    QCOMPARE(rpc(1, firstSession, "open")["status"].toInt(), 200);
    QCOMPARE(rpc(2, secondSession, "open")["status"].toInt(), 200);
    QCOMPARE(rpc(2, firstSession, "request", "/api/state")["status"].toInt(), 401);
    QCOMPARE(rpc(1, firstSession, "request", "/api/send", "POST")["status"].toInt(), 403);
    const auto config = rpc(1, firstSession, "request", "/api/config")["body"].toObject();
    const auto icons = config["alertIcons"].toObject();
    for (const auto &kind : {"prime", "subscription", "gift", "bits"}) {
        const auto data = str(icons[kind]);
        QVERIFY(data.startsWith("data:image/png;base64,"));
        QImage image;
        QVERIFY(image.loadFromData(QByteArray::fromBase64(data.section(',', 1).toLatin1()), "PNG"));
        QCOMPARE(image.convertToFormat(QImage::Format_ARGB32), alertIcon(kind).convertToFormat(QImage::Format_ARGB32));
    }
    const auto state = [&](int tab, const QString &session) {
        return rpc(tab, session, "request", "/api/state")["body"].toObject();
    };
    auto one = state(1, firstSession);
    const auto two = state(2, secondSession);
    QVERIFY(one["ready"].toBool() && one["replay"].toBool());
    QVERIFY(two["ready"].toBool() && two["replay"].toBool());
    QCOMPARE(one["sources"].toArray().size(), 1);
    QCOMPARE(two["sources"].toArray().size(), 1);
    QVERIFY(one["sources"].toArray().at(0).toObject()["readOnly"].toBool());
    QCOMPARE(str(one["sources"].toArray().at(0).toObject()["headerText"]), "VOD");
    QVERIFY(one["sources"].toArray().at(0).toObject()["key"] != two["sources"].toArray().at(0).toObject()["key"]);
    const auto message = [](const QJsonObject &snapshot) { return snapshot["messages"].toArray().at(0).toObject(); };
    QCOMPARE(str(message(one)["text"]), "at 3");
    QCOMPARE(str(message(two)["text"]), "at 31");
    playback(1, 70, true);
    QTest::qWait(220);
    one = state(1, firstSession);
    QCOMPARE(one["messages"].toArray().size(), 1);
    QCOMPARE(str(message(one)["time"]), "0:01:01");
    QCOMPARE(str(message(state(2, secondSession))["text"]), "at 31");
    bridge->removePlayer(client + ":1", true);
    QCOMPARE(bridge->browserChatSources().size(), 1);
    QCOMPARE(rpc(1, firstSession, "request", "/api/state")["status"].toInt(), 403);
}
