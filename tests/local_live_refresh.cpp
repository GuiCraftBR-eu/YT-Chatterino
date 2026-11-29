#include "native_tests.hpp"
#include "vod.hpp"

void NativeTests::youtubeLivePollProbe() {
    const QString video = qEnvironmentVariable("YTCHATTERINO_TEST_YOUTUBE_POLL");
    if (video.isEmpty()) QSKIP("Set YTCHATTERINO_TEST_YOUTUBE_POLL for a public live-poll probe.");
    QVERIFY(videoId(video) == video);
    app->net.transport = {};
    app->accounts.google = {};
    app->hub.testMode = false;
    auto *source = app->hub.source("youtube", video);
    QElapsedTimer deadline; deadline.start();
    while (str(source->activePoll["text"]).isEmpty() && deadline.elapsed() < 20000) QTest::qWait(100);
    if (str(source->activePoll["text"]).isEmpty())
        for (const auto &message : source->history) if (message.system) qInfo().noquote() << "CHAT_STATUS" << message.text;
    QVERIFY(!str(source->activePoll["text"]).isEmpty());
    QVERIFY(!source->activePoll["choices"].toArray().isEmpty());
    qInfo().noquote() << "PUBLIC_POLL" << str(source->activePoll["text"]) << str(source->activePoll["options"]);
    source->stop(); app->hub.testMode = true;
}

void NativeTests::youtubeCurrentPollFormatAndVoting() {
    auto *yt = app->hub.source("youtube", "s55hDjgqQ1w");
    const QString question = QString::fromUtf8("Qual é a melhor opção?");
    const QJsonArray choices{QJsonObject{{"text", QJsonObject{{"runs", QJsonArray{QJsonObject{{"text", "A"}}}}}}},
                             QJsonObject{{"text", QJsonObject{{"runs", QJsonArray{QJsonObject{{"text", "B"}}}}}}}};
    const QJsonObject poll{{"liveChatPollId", "poll-id"}, {"choices", choices},
        {"header", QJsonObject{{"pollHeaderRenderer", QJsonObject{{"pollQuestion", QJsonObject{
            {"runs", QJsonArray{QJsonObject{{"text", question}}}}}}}}}}};
    yt->youtubeActions({QJsonObject{{"showLiveChatActionPanelAction", QJsonObject{{"panelToShow", QJsonObject{
        {"liveChatActionPanelRenderer", QJsonObject{{"contents", QJsonObject{{"pollRenderer", poll}}}}}}}}}}}, true);
    QCOMPARE(str(yt->activePoll["text"]), question);
    const QJsonObject entity{{"collapsedMetadataText", QJsonObject{{"runs", QJsonArray{
        QJsonObject{{"text", "Poll · 100 votes ·"}}, QJsonObject{{"text", " " + question}}}}}},
        {"pollChoiceStates", QJsonArray{QJsonObject{{"key", 1}, {"value", QJsonObject{{"voteRatio", 0.75}}}},
                                       QJsonObject{{"key", 0}, {"value", QJsonObject{{"voteRatio", 0.25}}}}}}};
    yt->youtubeWebPollState({{"frameworkUpdates", QJsonObject{{"payload", QJsonObject{{"liveChatPollStateEntity", entity}}}}}});
    QCOMPARE(str(yt->activePoll["text"]), question);
    QCOMPARE(str(yt->activePoll["options"]), QString("A (25%) · B (75%)"));
    auto *pane = app->addWorkspace({yt})->focusedPane.data();
    QVERIFY(!pane->findChild<QToolButton *>("open-youtube-poll"));
    yt->setBrowserPanels({}, {{"text", question}, {"state", "open"}, {"choices", QJsonArray{
        QJsonObject{{"id", "option-0"}, {"label", "A"}}, QJsonObject{{"id", "option-1"}, {"label", "B"}}}}}, {});
    bool sent = false;
    pane->voteBrowserPoll = [&](Source *source, const QString &q, const QString &id, const QString &label, JsonCallback done) {
        QCOMPARE(source, yt); QCOMPARE(q, question); QCOMPARE(id, QString("option-1")); QCOMPARE(label, QString("B"));
        sent = true; done({{"status", "confirmed"}}, {});
    };
    pane->refreshDecorations();
    auto *select = pane->findChild<QComboBox *>("youtube-poll-choice");
    auto *vote = pane->findChild<QPushButton *>("youtube-poll-vote");
    QVERIFY(select); QVERIFY(vote); select->setCurrentIndex(2); vote->click();
    QVERIFY(sent); QTRY_VERIFY(pane->findChild<QLabel *>("youtube-poll-status"));
    QVERIFY(pane->findChild<QLabel *>("youtube-poll-status")->text().contains("confirmed", Qt::CaseInsensitive));
}

void NativeTests::engagementPanelsHideOnHover() {
    auto *yt = app->hub.source("youtube", "abcdefghijk");
    auto *kick = app->hub.source("kick", "example");
    yt->setDecorations({}, {{"id", "yt-1"}, {"text", "YouTube question"}, {"options", "Yes · No"}});
    twitch->setDecorations({}, {{"id", "tw-1"}, {"text", "Twitch question"}, {"options", "A · B"}});
    twitch->setPrediction({{"id", "pred-1"}, {"text", "Twitch prediction"}, {"status", "ACTIVE"}});
    kick->setDecorations({}, {{"text", "Kick question"}});
    auto *pane = app->addWorkspace({yt, twitch, kick})->focusedPane.data();
    const QString screenshot = qEnvironmentVariable("YTCHATTERINO_TEST_PANELS_SCREENSHOT");
    if (!screenshot.isEmpty()) configureApplication(*qobject_cast<QApplication *>(qApp));
    app->show(); QCoreApplication::processEvents();
    const auto panelFor = [pane](const QString &kind, Source *source) -> QWidget * {
        for (auto *panel : pane->findChildren<QWidget *>("engagement-" + kind))
            if (panel->property("sourceKey").toString() == source->key) return panel;
        return nullptr;
    };
    auto *ytPanel = panelFor("poll", yt); auto *twPanel = panelFor("poll", twitch);
    auto *prediction = panelFor("prediction", twitch);
    QVERIFY(ytPanel); QVERIFY(twPanel); QVERIFY(prediction); QVERIFY(!panelFor("poll", kick));
    auto *hideYt = ytPanel->findChild<QToolButton *>("hide-poll"); QVERIFY(hideYt);
    QTest::mouseMove(pane->input, QPoint(4, 4)); QCoreApplication::processEvents();
    QTest::mouseMove(ytPanel, QPoint(10, 10));
    QTRY_VERIFY_WITH_TIMEOUT(!hideYt->isHidden(), 1000);
    yt->setDecorations({}, {{"id", "yt-1"}, {"text", "YouTube question"}, {"options", "Yes (60%) · No (40%)"}});
    ytPanel = panelFor("poll", yt); QVERIFY(ytPanel);
    hideYt = ytPanel->findChild<QToolButton *>("hide-poll"); QVERIFY(hideYt);
    QTRY_VERIFY_WITH_TIMEOUT(!hideYt->isHidden(), 1000);
    QTest::mouseMove(pane->input, QPoint(4, 4));
    QTRY_VERIFY_WITH_TIMEOUT(hideYt->isHidden(), 1000);
    QEvent leave(QEvent::Leave); QApplication::sendEvent(ytPanel, &leave); QVERIFY(hideYt->isHidden());
    QEnterEvent enter(QPointF(2, 2), QPointF(2, 2), QPointF(2, 2));
    QApplication::sendEvent(ytPanel, &enter); QVERIFY(!hideYt->isHidden());
    if (!screenshot.isEmpty()) QVERIFY(pane->grab().save(screenshot));
    QApplication::sendEvent(ytPanel, &leave); QVERIFY(hideYt->isHidden());
    QApplication::sendEvent(ytPanel, &enter); hideYt->click();
    QTRY_VERIFY(!panelFor("poll", yt)); QVERIFY(panelFor("poll", twitch)); QVERIFY(panelFor("prediction", twitch));
    yt->setDecorations({}, {{"id", "yt-1"}, {"text", "YouTube question"}, {"options", "Yes (80%) · No (20%)"}});
    QVERIFY(!panelFor("poll", yt));
    yt->setDecorations({}, {{"id", "yt-2"}, {"text", "YouTube question"}, {"options", "Yes · No"}});
    QVERIFY(panelFor("poll", yt));

    twPanel = panelFor("poll", twitch); QVERIFY(twPanel);
    auto *hideTw = twPanel->findChild<QToolButton *>("hide-poll"); QVERIFY(hideTw);
    QApplication::sendEvent(twPanel, &enter); hideTw->click();
    QTRY_VERIFY(!panelFor("poll", twitch)); QVERIFY(panelFor("prediction", twitch));
    prediction = panelFor("prediction", twitch); QVERIFY(prediction);
    auto *hidePrediction = prediction->findChild<QToolButton *>("hide-prediction"); QVERIFY(hidePrediction);
    QApplication::sendEvent(prediction, &leave); QVERIFY(hidePrediction->isHidden());
    QApplication::sendEvent(prediction, &enter); QVERIFY(!hidePrediction->isHidden());
    hidePrediction->click(); QTRY_VERIFY(!panelFor("prediction", twitch));
    twitch->setPrediction({{"id", "pred-2"}, {"text", "Twitch prediction"}, {"status", "ACTIVE"}});
    QVERIFY(panelFor("prediction", twitch));
    QVERIFY(!pane->findChild<QToolButton *>("open-youtube-poll"));
    bool kickPresent = false;
    for (auto *label : pane->findChildren<QLabel *>("chat-decoration"))
        if (label->text().contains("Kick question")) kickPresent = true;
    QVERIFY(kickPresent);
}

void NativeTests::kickStaffAndVerifiedBadgesRender() {
    const QJsonObject identity{{"badges", QJsonArray{
        QJsonObject{{"type", "staff"}, {"text", "Kick Staff"}},
        QJsonObject{{"type", "verified_channel"}, {"text", "Verified channel"}}}}};
    auto message = parseKick({{"id", "kick-special"}, {"sender", QJsonObject{{"username", "KickUser"},
        {"id", 1}, {"identity", identity}}}, {"content", "Hello"}});
    QCOMPARE(message.badges.size(), 2);
    QCOMPARE(message.badges[0].role, QString("staff")); QCOMPARE(message.badges[1].role, QString("verified"));
    auto *source = app->hub.source("kick", "badges"); source->publish(message);
    auto *pane = app->addWorkspace({source})->focusedPane.data();
    pane->view->setMessages(source->history);
    auto doc = pane->view->document(0); QVERIFY(doc);
    QVERIFY(doc->toHtml().contains("badge:kick-staff")); QVERIFY(doc->toHtml().contains("badge:kick-verified"));
    QVERIFY(!doc->toPlainText().contains("Kick Staff")); QVERIFY(!doc->toPlainText().contains("Verified channel"));
    for (const auto &id : {QString("badge:kick-staff"), QString("badge:kick-verified")})
        QVERIFY(!doc->resource(QTextDocument::ImageResource, QUrl(id)).value<QImage>().isNull());
    const QString imageUrl = "https://files.kick.com/chat/staff.png";
    auto cached = QSharedPointer<Images::Entry>::create();
    cached->image = QImage(20, 20, QImage::Format_ARGB32); cached->image.fill(Qt::green);
    app->images.cache[imageUrl] = cached;
    message.badges[0].urls = {imageUrl}; message.seq = 123456; message.source = source->key;
    pane->view->setMessages({message});
    QVERIFY(pane->view->document(0)->toHtml().contains(imageUrl));
    QVERIFY(!pane->view->document(0)->toHtml().contains("badge:kick-staff"));
    message.badges[0].urls.clear();
    auto *vod = app->hub.vodSource(QUrl("https://kick.com/badges/videos/00000000-0000-0000-0000-000000000001"));
    QVERIFY(vod); vod->publish(message); pane->setSources({vod}); pane->view->setMessages(vod->history);
    QVERIFY(pane->view->document(0)->toHtml().contains("badge:kick-staff"));
    QVERIFY(pane->view->document(0)->toHtml().contains("badge:kick-verified"));
}

void NativeTests::similarRefreshScansAllOpenChannels() {
    auto *one = app->hub.source("twitch", "alpha");
    auto *two = app->hub.source("kick", "bravo");
    auto *three = app->hub.source("twitch", "charlie");
    app->addWorkspace({one, two}); app->addWorkspace({three});
    QSet<QString> lookedUp;
    app->net.transport = [&](QUrl url, QByteArray, QByteArray body, QMap<QByteArray, QByteArray>, BytesCallback done) {
        if (url.path() == "/gql")
            lookedUp.insert("twitch:" + str(at(QJsonDocument::fromJson(body).object(), {"variables", "login"})));
        else lookedUp.insert(url.path());
        done({}, "HTTP 404");
    };
    app->refreshAllSimilarLive(true);
    app->refreshAllSimilarLive(true);
    QVERIFY(app->similarRefreshAgain);
    QTRY_VERIFY_WITH_TIMEOUT(!app->similarRefreshBusy, 10000);
    QVERIFY(lookedUp.contains("/api/v2/channels/alpha"));
    QVERIFY(lookedUp.contains("/@alpha/streams"));
    QVERIFY(lookedUp.contains("twitch:bravo"));
    QVERIFY(lookedUp.contains("/@bravo/streams"));
    QVERIFY(lookedUp.contains("/api/v2/channels/charlie"));
    QSignalSpy live(&app->hub, &Hub::liveStarted);
    app->testMode = false;
    app->hub.liveChange("twitch", "alpha", "Alpha", false, true);
    app->hub.liveChange("twitch", "alpha", "Alpha", true, true);
    QCOMPARE(live.size(), 1); QVERIFY(app->similarRefreshTimer.isActive());
    app->hub.liveChange("twitch", "alpha", "Alpha", true, true);
    QCOMPARE(live.size(), 1);
    app->similarRefreshTimer.stop(); app->testMode = true;
}

void NativeTests::similarRefreshFindsOwnYoutubeStream() {
    const QString channel = qEnvironmentVariable("YTCHATTERINO_TEST_CHANNEL_ID", "UCabcdefghijklmnopqrstuv");
    const QString video = qEnvironmentVariable("YTCHATTERINO_TEST_CHANNEL_VIDEO", "abcdefghijk");
    QByteArray publicListing;
    const QString listingPath = qEnvironmentVariable("YTCHATTERINO_TEST_CHANNEL_LISTING");
    if (!listingPath.isEmpty()) {
        QFile listing(listingPath); QVERIFY(listing.open(QIODevice::ReadOnly)); publicListing = listing.readAll();
    }
    auto *old = app->hub.source("youtube", "oldvideo005");
    old->header = {{"channel_id", channel}, {"channel", "A Very Long YouTube Channel Display Name"}, {"live", false}};
    auto *pane = app->addWorkspace({old})->focusedPane.data();
    app->net.transport = [&](QUrl url, QByteArray, QByteArray, QMap<QByteArray, QByteArray>, BytesCallback done) {
        if (url.path() == "/channel/" + channel + "/streams") {
            done(publicListing.isEmpty() ? QByteArray(R"(ytInitialData = {"contents":[{"videoRenderer":{"videoId":"abcdefghijk","title":{"simpleText":"Live"},"badges":[{"style":"LIVE"}]}}]};)") : publicListing, {});
        } else if (url.path() == "/watch") {
            const QString requested = QUrlQuery(url).queryItemValue("v");
            const auto data = QJsonObject{{"videoDetails", QJsonObject{{"videoId", requested}, {"channelId", channel}, {"isLive", requested == video}}}};
            done("ytInitialPlayerResponse = " + QJsonDocument(data).toJson(QJsonDocument::Compact) + ";", {});
        } else done({}, "HTTP 404");
    };
    app->suggestSimilarLive(old, pane, true);
    QVERIFY(!pane->sources.contains(old));
    QVERIFY(pane->sources.contains(app->hub.sources.value(video)));
}

void NativeTests::similarRefreshReplacesOnlyVerifiedOfflineYoutube() {
    const QString channel = "UCabcdefghijklmnopqrstuv", replacement = "abcdefghijk";
    auto *old = app->hub.source("youtube", "oldvideo001");
    old->header = {{"channel_id", channel}, {"channel", "Creator"}, {"live", false}};
    auto *pane = app->addWorkspace({twitch, old})->focusedPane.data();
    pane->target->setCurrentIndex(pane->target->findData(old->key));
    int watched = 0;
    app->net.transport = [&](QUrl url, QByteArray, QByteArray, QMap<QByteArray, QByteArray>, BytesCallback done) {
        if (url.path() == "/@guicraft_/streams") {
            done(R"(ytInitialData = {"contents":[{"videoRenderer":{"videoId":"abcdefghijk","title":{"simpleText":"Live"},"badges":[{"style":"LIVE"}]}}]};)", {});
        } else if (url.path() == "/watch") {
            const QString requested = QUrlQuery(url).queryItemValue("v");
            if (requested == replacement) ++watched;
            const auto data = QJsonObject{{"videoDetails", QJsonObject{{"videoId", requested}, {"channelId", channel}, {"isLive", requested == replacement}}}};
            done("ytInitialPlayerResponse = " + QJsonDocument(data).toJson(QJsonDocument::Compact) + ";", {});
        } else done({}, "HTTP 404");
    };
    app->suggestSimilarLive(twitch, pane, true);
    QCOMPARE(watched, 1);
    QCOMPARE(pane->sources.size(), 2);
    QVERIFY(!pane->sources.contains(old));
    QVERIFY(pane->sources.contains(app->hub.sources.value(replacement)));
    QCOMPARE(pane->target->currentData().toString(), replacement);

    auto *unrelated = app->hub.source("youtube", "oldvideo002");
    unrelated->header = {{"channel_id", "UCzyxwvutsrqponmlkjihgfe"}, {"channel", "Other"}, {"live", false}};
    pane->setSources({twitch, unrelated});
    app->suggestSimilarLive(twitch, pane, true);
    QVERIFY(pane->sources.contains(unrelated));
    QVERIFY(!pane->sources.contains(app->hub.sources.value(replacement)));
    auto *list = app->findChild<QListWidget *>("similar-live-channels"); QVERIFY(list);
    QCOMPARE(list->count(), 1); QCOMPARE(list->item(0)->checkState(), Qt::Unchecked);
    qobject_cast<QDialog *>(list->window())->reject();
}

void NativeTests::similarRefreshWaitsForYoutubeMetadataAndSelection() {
    const QString channel = "UCabcdefghijklmnopqrstuv";
    auto *old = app->hub.source("youtube", "oldvideo003");
    auto *pane = app->addWorkspace({twitch, old})->focusedPane.data();
    auto watch = [&](QString video, BytesCallback done) {
        const auto data = QJsonObject{{"videoDetails", QJsonObject{{"videoId", video}, {"channelId", channel},
                                                                   {"isLive", video == "abcdefghijk" || video == "lmnopqrstuv"}}}};
        done("ytInitialPlayerResponse = " + QJsonDocument(data).toJson(QJsonDocument::Compact) + ";", {});
    };
    app->net.transport = [&](QUrl url, QByteArray, QByteArray, QMap<QByteArray, QByteArray>, BytesCallback done) {
        if (url.path() == "/watch") watch(QUrlQuery(url).queryItemValue("v"), done);
        else done({}, "HTTP 404");
    };
    app->tryReplaceOfflineYoutube(pane, {{"platform", "youtube"}, {"id", "abcdefghijk"}});
    QVERIFY(pane->sources.contains(old));
    old->header = {{"channel_id", channel}, {"channel", "Creator"}, {"live", false}};
    emit old->changed();
    QVERIFY(!pane->sources.contains(old));
    QVERIFY(pane->sources.contains(app->hub.sources.value("abcdefghijk")));

    auto *live = app->hub.source("youtube", "oldvideo004");
    live->header = {{"channel_id", channel}, {"channel", "Creator"}, {"live", true}};
    pane->setSources({twitch, live});
    app->tryReplaceOfflineYoutube(pane, {{"platform", "youtube"}, {"id", "lmnopqrstuv"}});
    QVERIFY(pane->sources.contains(live)); QVERIFY(!pane->sources.contains(app->hub.sources.value("lmnopqrstuv")));

    live->header["live"] = false;
    app->net.transport = [&](QUrl url, QByteArray, QByteArray, QMap<QByteArray, QByteArray>, BytesCallback done) {
        const QString id = QUrlQuery(url).queryItemValue("v");
        const auto data = QJsonObject{{"videoDetails", QJsonObject{{"videoId", id}, {"channelId", channel}, {"isLive", true}}}};
        done("ytInitialPlayerResponse = " + QJsonDocument(data).toJson(QJsonDocument::Compact) + ";", {});
    };
    app->tryReplaceOfflineYoutube(pane, {{"platform", "youtube"}, {"id", "lmnopqrstuv"}});
    QVERIFY(pane->sources.contains(live)); QVERIFY(!pane->sources.contains(app->hub.sources.value("lmnopqrstuv")));
    app->net.transport = [&](QUrl url, QByteArray, QByteArray, QMap<QByteArray, QByteArray>, BytesCallback done) {
        if (url.path() == "/@guicraft_/streams") {
            done(R"(ytInitialData = {"contents":[{"videoRenderer":{"videoId":"abcdefghijk","title":{"simpleText":"One"},"badges":[{"style":"LIVE"}]}},{"videoRenderer":{"videoId":"lmnopqrstuv","title":{"simpleText":"Two"},"badges":[{"style":"LIVE"}]}}]};)", {});
        } else if (url.path() == "/watch") watch(QUrlQuery(url).queryItemValue("v"), done);
        else done({}, "HTTP 404");
    };
    app->suggestSimilarLive(twitch, pane, true);
    QVERIFY(pane->sources.contains(live));
    auto *list = app->findChild<QListWidget *>("similar-live-channels"); QVERIFY(list); QCOMPARE(list->count(), 2);
    list->item(1)->setCheckState(Qt::Checked);
    auto *dialog = qobject_cast<QDialog *>(list->window()); QVERIFY(dialog);
    dialog->findChild<QDialogButtonBox *>()->button(QDialogButtonBox::Ok)->click();
    QVERIFY(!pane->sources.contains(live));
    QVERIFY(pane->sources.contains(app->hub.sources.value("lmnopqrstuv")));
    QVERIFY(!pane->sources.contains(app->hub.sources.value("abcdefghijk")));
}

void NativeTests::youtubeRealVideoReplacementProbe() {
    const QString oldPath = qEnvironmentVariable("YTCHATTERINO_TEST_ENDED_VIDEO_HTML");
    const QString newPath = qEnvironmentVariable("YTCHATTERINO_TEST_LIVE_VIDEO_HTML");
    if (oldPath.isEmpty() || newPath.isEmpty()) QSKIP("Set both public YouTube video sample paths for the real-data probe.");
    QFile oldFile(oldPath), newFile(newPath); QVERIFY(oldFile.open(QIODevice::ReadOnly)); QVERIFY(newFile.open(QIODevice::ReadOnly));
    const QByteArray oldHtml = oldFile.readAll(), newHtml = newFile.readAll();
    const auto oldPlayer = embeddedJson(QString::fromUtf8(oldHtml), "ytInitialPlayerResponse");
    const auto newPlayer = embeddedJson(QString::fromUtf8(newHtml), "ytInitialPlayerResponse");
    const auto oldDetails = oldPlayer["videoDetails"].toObject(), newDetails = newPlayer["videoDetails"].toObject();
    const QString oldId = str(oldDetails["videoId"]), newId = str(newDetails["videoId"]), channel = str(oldDetails["channelId"]);
    QVERIFY(!oldId.isEmpty()); QVERIFY(!newId.isEmpty()); QCOMPARE(str(newDetails["channelId"]), channel);
    QVERIFY(newDetails["isLive"].toBool());
    auto *old = app->hub.source("youtube", oldId);
    old->header = {{"channel_id", channel}, {"channel", oldDetails["author"]}, {"live", false}};
    auto *pane = app->addWorkspace({twitch, old})->focusedPane.data();
    app->net.transport = [=](QUrl url, QByteArray, QByteArray, QMap<QByteArray, QByteArray>, BytesCallback done) {
        const QString id = QUrlQuery(url).queryItemValue("v");
        if (url.path() == "/watch" && id == oldId) done(oldHtml, {});
        else if (url.path() == "/watch" && id == newId) done(newHtml, {});
        else done({}, "Unexpected test request");
    };
    app->tryReplaceOfflineYoutube(pane, {{"platform", "youtube"}, {"id", newId}});
    QVERIFY(!pane->sources.contains(old)); QVERIFY(pane->sources.contains(app->hub.sources.value(newId)));
}
