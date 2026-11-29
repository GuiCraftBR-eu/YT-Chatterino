#pragma once
#include "updater.hpp"
#include "view.hpp"

namespace yc {
class SettingsWindow;
class ThreadWindow;
class PhoneServer;
class VodBridge;

class MainWindow : public QMainWindow {
    Q_OBJECT
  public:
    MainWindow(QString profile = {}, bool testMode = false, bool obsDock = false, bool embedded = false);
    ~MainWindow() override;
    Config cfg;
    Network net;
    Quota quota;
    Accounts accounts;
    Images images;
    Hub hub;
    Updater updater;
    QTabWidget *tabs;
    QLabel *quotaLabel;
    QToolButton *updateArrow, *gear, *addButton;
    QPointer<SettingsWindow> settings;
    QPointer<PhoneServer> phoneServer;
    VodBridge *vodBridge = nullptr;
    QPointer<QDialog> phoneDialog;
    QPointer<Pane> phoneTarget;
    QTranslator *standardTranslator = nullptr;
    QHash<QString, QPointer<QDialog>> userCards;
    QHash<QString, QPointer<ThreadWindow>> threads;
    QList<QPointer<QDialog>> popupWindows;
    QTimer sessionTimer;
    QTimer similarRefreshTimer;
    struct SimilarJob { QPointer<Source> source; QPointer<Pane> pane; };
    QQueue<SimilarJob> similarJobs;
    QHash<Pane *, QPointer<QDialog>> similarDialogs;
    QHash<QString, QJsonArray> similarRefreshCache;
    QSet<QString> pendingYoutubeReplacements;
    bool similarRefreshBusy = false, similarRefreshAgain = false;
    bool restoring = false, testMode = false, obsDockMode = false;
    QPointer<Pane> obsPane;
    QTimer obsYoutubeTimer;
    QString obsYoutubeChannel, obsYoutubeVideo;
    quint64 obsYoutubeEpoch = 0;
    bool obsYoutubePending = false;
    QJsonArray closedTabs;
    Workspace *current() const;
    Pane *currentPane() const;
    Workspace *addWorkspace(QList<Source *> sources, QString title = {});
    void attachPane(Pane *pane);
    void pruneSources();
    void addChats(QString mode = "tabs", Pane *anchor = nullptr);
    void openChats(const QStringList &links, QString mode = "tabs", Pane *anchor = nullptr);
    void suggestSimilarLive(Source *source, Pane *pane, bool allowTest = false,
                            std::function<void()> finished = {});
    void scheduleSimilarRefresh();
    void refreshAllSimilarLive(bool allowTest = false);
    void pumpSimilarRefresh(bool allowTest = false);
    void tryReplaceOfflineYoutube(Pane *pane, const QJsonObject &row);
    void verifyOfflineYoutube(Pane *pane, Source *old, const QString &video, const QString &channel);
    void applyYoutubeReplacement(Pane *pane, const QString &video, const QString &channel,
                                 const QString &verifiedOld = {});
    void reconnectChannel(Source *source, Pane *pane, bool allowTest = false);
    void showSettings(QString page = "Accounts");
    void gearMenu();
    void paneMenu(Pane *pane, QPoint position);
    void showRecentActivity(Pane *pane, Source *only = nullptr);
    void showPhone(Pane *pane);
    void openPopup(Pane *pane, bool overlay);
    void editTwitchChatModes(Source *source);
    void showVod();
    void startVodBridge(quint16 port = 37367);
    void populatePaneMenu(QMenu &menu, Pane *pane);
    void tabMenu(int index, QPoint position);
    void messageMenu(Pane *pane, Message message, QPoint position);
    void populateMessageMenu(QMenu &menu, Pane *pane, Message message);
    void showUser(Pane *pane, Source *source, Message message);
    void showThread(Source *source, Message message);
    void editChannel(Source *source);
    void filters(Pane *pane);
    void saveChannel(Source *source);
    void openSaved(QJsonObject channel);
    void highlightUser(QString name);
    void setMessageCap(Pane *pane);
    void allPause(bool pause);
    void quickSwitch();
    void globalSearch();
    void changeFont(int delta, bool reset = false);
    void closeTab(int index);
    void refreshTabs();
    void refreshQuota();
    void refreshLanguage();
    void saveSession();
    void restoreSession();
    void applyTopmost();
    void syncObsAccounts();
    void refreshObsYoutube();

  protected:
    void closeEvent(QCloseEvent *) override;
    void moveEvent(QMoveEvent *) override;
    void resizeEvent(QResizeEvent *) override;
    bool eventFilter(QObject *, QEvent *) override;
};

class ThreadWindow : public QDialog {
    Q_OBJECT
  public:
    ThreadWindow(MainWindow *main, Source *source, Message selected, QString root);
    MainWindow *main;
    QPointer<Source> source;
    Pane *pane;
    QString root;
    Message parentMessage;
    QVector<Message> messages;
    void incoming(Message message);
    void rebuild();
};

class SettingsWindow : public QDialog {
    Q_OBJECT
  public:
    explicit SettingsWindow(MainWindow *main);
    MainWindow *main;
    QLineEdit *search;
    QFrame *sidebar = nullptr;
    QLabel *heading;
    QTreeWidget *navigation;
    QListWidget *results;
    QStackedWidget *pages;
    QWidget *applyBar;
    QPushButton *applyButton;
    QHash<QString, QWidget *> built;
    QHash<QString, QPointer<QPushButton>> applyActions;
    QString currentPage;
    QMap<QString, QStringList> searchItems;
    void showPage(QString page);
    QWidget *buildPage(QString page);
    void searchSettings();
    void rebuildLanguage();
    void resizeEvent(QResizeEvent *event) override;
    QWidget *accountsPage();
    QWidget *appearancePage();
    QWidget *messagesPage();
    QWidget *imageLoadingPage();
    QWidget *moderationPage();
    QWidget *highlightsPage();
    QWidget *notificationsPage();
    QWidget *savedPage();
    QWidget *quotaPage();
    QWidget *updatesPage();
    QWidget *shortcutsPage();
    QWidget *tutorialPage();
    void showYoutubeGuide();
    void showKickGuide();
};
} // namespace yc
