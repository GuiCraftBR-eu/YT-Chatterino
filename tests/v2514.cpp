#include "native_tests.hpp"
#include <QTcpServer>
#include <QTcpSocket>

void NativeTests::youtubeOriginalApiMessages() {
    auto *source = app->hub.source("youtube", "abcdefghijk");
    source->apiActive = true;
    source->header["live_chat_id"] = "chat";
    const QJsonObject author{{"channelId", "viewer-id"}, {"displayName", "Viewer"}};
    auto item = [author](QString id, QJsonObject snippet) {
        return QJsonObject{{"id", id}, {"authorDetails", author}, {"snippet", snippet}};
    };
    const QJsonArray items{
        item("one", {{"type", "textMessageEvent"}, {"displayMessage", "Hello everyone!"},
                     {"textMessageDetails", QJsonObject{{"messageText", QString::fromUtf8("Olá, pessoal!")}}}}),
        item("two", {{"type", "superChatEvent"}, {"displayMessage", "Thank you!"},
                     {"superChatDetails", QJsonObject{{"amountDisplayString", "R$ 5.00"},
                                                       {"userComment", QString::fromUtf8("Obrigado!")}}}}),
        item("three", {{"type", "memberMilestoneChatEvent"}, {"displayMessage", "Good night!"},
                       {"memberMilestoneChatDetails", QJsonObject{{"userComment", QString::fromUtf8("Boa noite!")}}}}),
        item("four", {{"type", "textMessageEvent"}, {"displayMessage", "Existing fallback"}})};
    app->net.transport = [items](QUrl url, QByteArray method, QByteArray,
                                 QMap<QByteArray, QByteArray>, BytesCallback done) {
        QCOMPARE(url.path(), QString("/youtube/v3/liveChat/messages"));
        QCOMPARE(method, QByteArray("GET"));
        done(QJsonDocument(QJsonObject{{"items", items}, {"nextPageToken", "page"}}).toJson(), {});
    };
    source->youtubeApiPoll();
    QCOMPARE(source->history.size(), 4);
    QCOMPARE(source->history[0].text, QString::fromUtf8("Olá, pessoal!"));
    QCOMPARE(source->history[1].text.mid(source->history[1].alertBodyStart), QString::fromUtf8("Obrigado!"));
    QCOMPARE(source->history[2].text, QString::fromUtf8("Boa noite!"));
    QCOMPARE(source->history[3].text, QString("Existing fallback"));
    for (const auto &language : {QString("en"), QString("pt-BR")}) {
        app->cfg.data["language"] = language;
        ChatView view(&app->hub);
        view.setMessages(source->history);
        QVERIFY(view.document(0)->toPlainText().contains(QString::fromUtf8("Olá, pessoal!")));
        QVERIFY(view.document(1)->toPlainText().contains(QString::fromUtf8("Obrigado!")));
        QVERIFY(view.document(2)->toPlainText().contains(QString::fromUtf8("Boa noite!")));
        QVERIFY(!view.document(1)->toPlainText().contains("Thank you!"));
    }
}

void NativeTests::youtubeChatCookiesAreIsolated() {
    QTcpServer server;
    QVERIFY(server.listen(QHostAddress::LocalHost, 0));
    QHash<QByteArray, QByteArray> requests;
    connect(&server, &QTcpServer::newConnection, &server, [&] {
        while (auto *socket = server.nextPendingConnection()) {
            auto data = QSharedPointer<QByteArray>::create();
            connect(socket, &QTcpSocket::readyRead, socket, [&, socket, data] {
                data->append(socket->readAll());
                if (!data->contains("\r\n\r\n") || socket->property("handled").toBool()) return;
                socket->setProperty("handled", true);
                requests[data->startsWith("GET /shared") ? "shared" : "youtube"] = *data;
                socket->write("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}");
                socket->disconnectFromHost();
            });
        }
    });
    const QString base = QString("http://127.0.0.1:%1").arg(server.serverPort());
    Network net;
    QVERIFY(net.manager.cookieJar()->setCookiesFromUrl({QNetworkCookie("PREF", "private-setting")}, QUrl(base)));
    int completed = 0;
    net.bytes(QUrl(base + "/shared"), [&](QByteArray, QString) { ++completed; });
    net.bytes(QUrl(base + "/youtube"), [&](QByteArray, QString) { ++completed; }, "GET", {}, {},
              Network::DefaultMaxBytes, Network::DefaultTimeoutMs, Network::Lane::YouTubeRead);
    QTRY_COMPARE_WITH_TIMEOUT(completed, 2, 5000);
    QVERIFY(requests.value("shared").contains("PREF=private-setting"));
    QVERIFY(!requests.value("youtube").contains("PREF=private-setting"));
}

void NativeTests::youtubeLiveOriginalProbe() {
    const auto video = qEnvironmentVariable("YTCHATTERINO_TEST_YOUTUBE_VIDEO");
    if (video.isEmpty()) QSKIP("Set YTCHATTERINO_TEST_YOUTUBE_VIDEO for an isolated public live-chat probe.");
    QVERIFY(videoId(video) == video);
    app->net.transport = {};
    app->accounts.google = {};
    app->hub.testMode = false;
    auto *source = app->hub.source("youtube", video);
    QElapsedTimer deadline; deadline.start();
    while (source->continuation.isEmpty() && deadline.elapsed() < 20000) QTest::qWait(100);
    if (source->continuation.isEmpty()) {
        for (const auto &message : source->history) if (message.system) qInfo().noquote() << "CHAT_STATUS" << message.text;
    }
    QVERIFY(!source->continuation.isEmpty());
    int count = 0;
    for (const auto &message : source->history) {
        if (message.system) continue;
        if (count++ < 12) qInfo().noquote() << "PUBLIC_CHAT_SAMPLE" << message.name << message.text;
    }
    QVERIFY2(count > 0, "The public chat did not contain any messages.");
    source->stop();
    app->hub.testMode = true;
}
